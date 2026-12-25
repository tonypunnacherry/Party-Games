import Peer from 'simple-peer';
import type { Instance as SimplePeer, Options as PeerOptions, SignalData } from 'simple-peer';
import type { ConnectionInfo, IMeshTransport, PeerStatus, SignalPayload } from './types';

export type PeerFactory = (options: PeerOptions) => SimplePeer;

export interface PeerMeshOptions {
  role: 'host' | 'peer';
  iceServers?: RTCIceServer[];
  maxPeers?: number;
  iceCompleteTimeoutMs?: number;
  connectionTimeoutMs?: number;
  createPeer?: PeerFactory;
}

type Listener<T> = (value: T) => void;

const defaultPeerFactory: PeerFactory = (options) => new Peer(options);

interface SimplePeerWithPeerConnection extends SimplePeer {
  _pc?: RTCPeerConnection | null;
}

async function inferConnectionInfo(peer: SimplePeer): Promise<ConnectionInfo> {
  // simple-peer does not expose getStats publicly; keep this optional and fall back when unavailable.
  const peerConnection = (peer as SimplePeerWithPeerConnection)._pc;
  if (!peerConnection) {
    return { kind: 'unknown', detail: 'The browser did not expose WebRTC route statistics.' };
  }

  const stats = await peerConnection.getStats();
  const entries = [...stats.values()];
  const transport = entries.find((entry) =>
    entry.type === 'transport' &&
    'selectedCandidatePairId' in entry &&
    typeof entry.selectedCandidatePairId === 'string',
  );
  const selectedPairId = transport && 'selectedCandidatePairId' in transport
    ? transport.selectedCandidatePairId
    : undefined;
  const selectedPair = selectedPairId ? stats.get(selectedPairId) : entries.find((entry) =>
    entry.type === 'candidate-pair' &&
    'state' in entry && entry.state === 'succeeded' &&
    'nominated' in entry && entry.nominated === true,
  );

  if (
    !selectedPair ||
    selectedPair.type !== 'candidate-pair' ||
    !('localCandidateId' in selectedPair) ||
    !('remoteCandidateId' in selectedPair) ||
    typeof selectedPair.localCandidateId !== 'string' ||
    typeof selectedPair.remoteCandidateId !== 'string'
  ) {
    return { kind: 'unknown', detail: 'The selected WebRTC route was not available.' };
  }

  const getCandidateType = (id: string): string | undefined => {
    const candidate = stats.get(id);
    return candidate && 'candidateType' in candidate && typeof candidate.candidateType === 'string'
      ? candidate.candidateType
      : undefined;
  };
  const localType = getCandidateType(selectedPair.localCandidateId);
  const remoteType = getCandidateType(selectedPair.remoteCandidateId);
  const hasLocalReflexiveCandidate = entries.some((entry) =>
    entry.type === 'local-candidate' &&
    'candidateType' in entry &&
    entry.candidateType === 'srflx',
  );
  const hasRemoteReflexiveCandidate = entries.some((entry) =>
    entry.type === 'remote-candidate' &&
    'candidateType' in entry &&
    entry.candidateType === 'srflx',
  );

  if (localType === 'host' && remoteType === 'host') {
    if (hasLocalReflexiveCandidate && hasRemoteReflexiveCandidate) {
      return {
        kind: 'same-wifi',
        detail: 'A direct local route was selected and both devices had STUN candidates available; this usually means they share a Wi-Fi network.',
      };
    }
    if (!hasLocalReflexiveCandidate && !hasRemoteReflexiveCandidate) {
      return {
        kind: 'offline-hotspot',
        detail: 'A direct local route was selected and neither device had STUN candidates available. This often means an offline hotspot, though Internet or router policies can also block STUN.',
      };
    }
    return {
      kind: 'unknown',
      detail: 'A direct local route was selected, but STUN reachability differed between devices.',
    };
  }

  if (localType === 'srflx' || localType === 'prflx' || localType === 'relay' ||
      remoteType === 'srflx' || remoteType === 'prflx' || remoteType === 'relay') {
    return {
      kind: 'across-wifi',
      detail: 'The selected route uses reflexive or relayed ICE candidates; this often means the devices are on different Wi-Fi networks.',
    };
  }

  return { kind: 'unknown', detail: 'The selected WebRTC route could not be classified.' };
}

export class PeerMesh implements IMeshTransport {
  private readonly peers = new Map<string, SimplePeer>();
  private readonly pendingSignals = new Set<(error: Error) => void>();
  private readonly messageListeners = new Set<(peerId: string, message: unknown) => void>();
  private readonly statusListeners = new Set<Listener<PeerStatus>>();
  private readonly role: PeerMeshOptions['role'];
  private readonly iceServers: RTCIceServer[];
  private readonly maxPeers: number;
  private readonly iceCompleteTimeoutMs: number;
  private readonly connectionTimeoutMs: number;
  private readonly connectionTimeouts = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly createPeer: PeerFactory;

  constructor(options: PeerMeshOptions) {
    this.role = options.role;
    this.iceServers = options.iceServers ?? [];
    this.maxPeers = options.maxPeers ?? 9;
    this.iceCompleteTimeoutMs = options.iceCompleteTimeoutMs ?? 10000;
    this.connectionTimeoutMs = options.connectionTimeoutMs ?? 25000;
    this.createPeer = options.createPeer ?? defaultPeerFactory;
  }

  async createOffer(peerId: string): Promise<SignalPayload> {
    if (this.role !== 'host') throw new Error('Only the host can create a pairing offer.');
    const peer = this.addPeer(peerId, true);
    return this.waitForSignal(peer, 'offer', peerId);
  }

  async acceptOffer(payload: SignalPayload): Promise<SignalPayload> {
    if (this.role !== 'peer') throw new Error('Only a joining player can accept a pairing offer.');
    if (payload.kind !== 'offer') throw new Error('Expected a host offer.');
    const peerId = payload.peerId;
    const peer = this.addPeer(peerId, false);
    const answerPromise = this.waitForSignal(peer, 'answer', peerId);
    this.startConnectionTimeout(peer, peerId);
    try {
      peer.signal(payload.signal);
    } catch (cause) {
      this.clearConnectionTimeout(peerId);
      throw cause;
    }
    return answerPromise;
  }

  acceptAnswer(payload: SignalPayload): void {
    if (this.role !== 'host') throw new Error('Only the host can accept a pairing answer.');
    if (payload.kind !== 'answer') throw new Error('Expected a player answer.');
    const peer = this.peers.get(payload.peerId);
    if (!peer) throw new Error(`No pending offer for ${payload.peerId}.`);
    this.startConnectionTimeout(peer, payload.peerId);
    try {
      peer.signal(payload.signal);
    } catch (cause) {
      this.clearConnectionTimeout(payload.peerId);
      throw cause;
    }
  }

  send(peerId: string, message: unknown): void {
    const peer = this.peers.get(peerId);
    if (!peer?.connected) throw new Error(`Player ${peerId} is not connected.`);
    peer.send(JSON.stringify(message));
  }

  broadcast(message: unknown): void {
    const serialized = JSON.stringify(message);
    for (const peer of this.peers.values()) {
      if (peer.connected) peer.send(serialized);
    }
  }

  onMessage(listener: (peerId: string, message: unknown) => void): () => void {
    this.messageListeners.add(listener);
    return () => this.messageListeners.delete(listener);
  }

  onPeerStatus(listener: Listener<PeerStatus>): () => void {
    this.statusListeners.add(listener);
    return () => this.statusListeners.delete(listener);
  }

  close(): void {
    for (const cancel of this.pendingSignals) cancel(new Error('Pairing was cancelled.'));
    for (const timeout of this.connectionTimeouts.values()) clearTimeout(timeout);
    this.connectionTimeouts.clear();
    const peers = [...this.peers.values()];
    this.peers.clear();
    for (const peer of peers) peer.destroy();
  }

  cancelPeer(peerId: string): void {
    const peer = this.peers.get(peerId);
    if (!peer) return;
    this.peers.delete(peerId);
    this.clearConnectionTimeout(peerId);
    peer.destroy();
    this.emitStatus({ peerId, connected: false });
  }

  private addPeer(peerId: string, initiator: boolean): SimplePeer {
    if (this.peers.has(peerId)) throw new Error(`A connection for ${peerId} already exists.`);
    if (this.peers.size >= this.maxPeers) throw new Error(`This room is full (maximum ${this.maxPeers + 1} devices).`);
    const peer = this.createPeer({
      initiator,
      trickle: false,
      allowHalfTrickle: false,
      iceCompleteTimeout: this.iceCompleteTimeoutMs,
      config: { iceServers: this.iceServers },
    });
    this.peers.set(peerId, peer);
    peer.on('data', (data) => {
      let message: unknown;
      try {
        message = JSON.parse(data.toString());
      } catch {
        return;
      }
      for (const listener of this.messageListeners) listener(peerId, message);
    });
    peer.on('connect', () => {
      this.clearConnectionTimeout(peerId);
      this.emitStatus({ peerId, connected: true, connectionInfo: { kind: 'checking' } });
      void inferConnectionInfo(peer)
        .then((connectionInfo) => {
          if (this.peers.get(peerId) === peer && peer.connected) {
            this.emitStatus({ peerId, connected: true, connectionInfo });
          }
        })
        .catch((cause: unknown) => {
          if (this.peers.get(peerId) === peer && peer.connected) {
            this.emitStatus({
              peerId,
              connected: true,
              connectionInfo: {
                kind: 'unknown',
                detail: `Could not read the WebRTC route: ${cause instanceof Error ? cause.message : String(cause)}`,
              },
            });
          }
        });
    });
    peer.on('close', () => {
      this.clearConnectionTimeout(peerId);
      const unexpected = this.peers.get(peerId) === peer;
      if (unexpected) this.peers.delete(peerId);
      this.emitStatus({
        peerId,
        connected: false,
        ...(unexpected ? { error: 'The peer closed the connection unexpectedly.' } : {}),
      });
    });
    peer.on('error', (error: Error) => {
      if (this.peers.get(peerId) === peer) this.peers.delete(peerId);
      this.clearConnectionTimeout(peerId);
      this.emitStatus({ peerId, connected: false, error: error.message });
    });
    return peer;
  }

  private waitForSignal(
    peer: SimplePeer,
    kind: SignalPayload['kind'],
    peerId: string,
  ): Promise<SignalPayload> {
    return new Promise((resolve, reject) => {
      let settled = false;
      let timeout: ReturnType<typeof setTimeout>;
      const cleanup = () => {
        clearTimeout(timeout);
        this.pendingSignals.delete(cancel);
        peer.removeListener('signal', onSignal);
        peer.removeListener('error', onError);
      };
      const finish = (callback: () => void) => {
        if (settled) return;
        settled = true;
        cleanup();
        callback();
      };
      const onSignal = (signal: SignalData) => finish(() => {
        resolve({ version: 1, kind, peerId, signal });
      });
      const onError = (error: Error) => finish(() => {
        this.peers.delete(peerId);
        reject(error);
      });
      const cancel = (error: Error) => finish(() => reject(error));
      timeout = setTimeout(() => {
        const error = new Error('WebRTC could not gather connection details in time. The network may block STUN or UDP; check the network and retry.');
        cancel(error);
        this.peers.delete(peerId);
        peer.destroy();
      }, this.iceCompleteTimeoutMs + 500);
      this.pendingSignals.add(cancel);
      peer.once('signal', onSignal);
      peer.once('error', onError);
    });
  }

  private emitStatus(status: PeerStatus): void {
    for (const listener of this.statusListeners) listener(status);
  }

  private startConnectionTimeout(peer: SimplePeer, peerId: string): void {
    this.clearConnectionTimeout(peerId);
    const timeout = setTimeout(() => {
      if (this.peers.get(peerId) !== peer || peer.connected) return;
      this.peers.delete(peerId);
      this.connectionTimeouts.delete(peerId);
      this.emitStatus({
        peerId,
        connected: false,
        error: `No peer-to-peer connection was established within ${Math.round(this.connectionTimeoutMs / 1000)} seconds.`,
      });
      peer.destroy();
    }, this.connectionTimeoutMs);
    this.connectionTimeouts.set(peerId, timeout);
  }

  private clearConnectionTimeout(peerId: string): void {
    const timeout = this.connectionTimeouts.get(peerId);
    if (timeout !== undefined) clearTimeout(timeout);
    this.connectionTimeouts.delete(peerId);
  }
}
