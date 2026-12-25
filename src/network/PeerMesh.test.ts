import { EventEmitter } from 'events';
import { describe, expect, it, vi } from 'vitest';
import type { Instance as SimplePeer, Options as PeerOptions, SignalData } from 'simple-peer';
import { PeerMesh } from './PeerMesh';

class MockPeer extends EventEmitter {
  connected = false;
  _pc?: RTCPeerConnection | null;
  sent: string[] = [];
  signal = vi.fn();
  destroy = vi.fn();
  send = (data: string) => this.sent.push(data);
}

const makeFactory = () => {
  const created: MockPeer[] = [];
  const factory = vi.fn((_options: PeerOptions) => {
    const peer = new MockPeer();
    created.push(peer);
    return peer as unknown as SimplePeer;
  });
  return { created, factory };
};

describe('PeerMesh', () => {
  it.each([
    ['same-wifi', 'host', 'host', ['srflx', 'srflx']],
    ['offline-hotspot', 'host', 'host', []],
    ['across-wifi', 'srflx', 'host', []],
    ['unknown', 'host', 'host', ['srflx']],
  ] as const)('infers a %s route from ICE statistics', async (expectedKind, localType, remoteType, extraTypes) => {
    const { created, factory } = makeFactory();
    const mesh = new PeerMesh({ role: 'host', createPeer: factory });
    const offerPromise = mesh.createOffer('seat-1');
    const peer = created[0];
    const stats = new Map<string, unknown>([
      ['transport', { id: 'transport', type: 'transport', selectedCandidatePairId: 'pair' }],
      ['pair', {
        id: 'pair',
        type: 'candidate-pair',
        state: 'succeeded',
        nominated: true,
        localCandidateId: 'local',
        remoteCandidateId: 'remote',
      }],
      ['local', { id: 'local', type: 'local-candidate', candidateType: localType }],
      ['remote', { id: 'remote', type: 'remote-candidate', candidateType: remoteType }],
      ...extraTypes.map((candidateType, index) => [
        `extra-${index}`,
        { id: `extra-${index}`, type: index === 1 ? 'remote-candidate' : 'local-candidate', candidateType },
      ] as [string, unknown]),
    ]) as unknown as RTCStatsReport;
    peer._pc = { getStats: vi.fn().mockResolvedValue(stats) } as unknown as RTCPeerConnection;
    const routeKinds: string[] = [];
    mesh.onPeerStatus(({ connectionInfo }) => {
      if (connectionInfo?.kind !== 'checking') routeKinds.push(connectionInfo?.kind ?? 'missing');
    });

    peer.emit('signal', { type: 'offer', sdp: 'offer' });
    await offerPromise;
    peer.connected = true;
    peer.emit('connect');
    await vi.waitFor(() => expect(routeKinds).toContain(expectedKind));
    mesh.close();
  });

  it('uses trickle-free host offers with offline ICE by default', async () => {
    const { created, factory } = makeFactory();
    const mesh = new PeerMesh({ role: 'host', createPeer: factory });
    const offerPromise = mesh.createOffer('seat-1');
    expect(factory).toHaveBeenCalledWith(expect.objectContaining({
      initiator: true,
      trickle: false,
      iceCompleteTimeout: 10000,
      config: { iceServers: [] },
    }));
    const signal = { type: 'offer', sdp: 'mock-sdp' } as SignalData;
    created[0].emit('signal', signal);
    await expect(offerPromise).resolves.toEqual({
      version: 1, kind: 'offer', peerId: 'seat-1', signal,
    });
  });

  it('accepts a join offer, sends messages only to connected peers, and reports status', async () => {
    const { created, factory } = makeFactory();
    const mesh = new PeerMesh({ role: 'peer', createPeer: factory });
    const statuses: boolean[] = [];
    mesh.onPeerStatus(({ connected }) => statuses.push(connected));
    const answerPromise = mesh.acceptOffer({
      version: 1,
      kind: 'offer',
      peerId: 'host',
      signal: { type: 'offer', sdp: 'offer' },
    });
    const peer = created[0];
    expect(peer.signal).toHaveBeenCalledWith({ type: 'offer', sdp: 'offer' });
    peer.emit('signal', { type: 'answer', sdp: 'answer' });
    await expect(answerPromise).resolves.toMatchObject({ kind: 'answer', peerId: 'host' });
    expect(() => mesh.send('host', { move: 'play' })).toThrow(/not connected/);
    peer.connected = true;
    peer.emit('connect');
    mesh.send('host', { move: 'play' });
    expect(JSON.parse(peer.sent[0])).toEqual({ move: 'play' });
    expect(statuses).toEqual([true]);
    mesh.close();
    expect(peer.destroy).toHaveBeenCalled();
  });

  it('limits the host mesh to seven remote players', async () => {
    const { factory } = makeFactory();
    const mesh = new PeerMesh({ role: 'host', maxPeers: 1, createPeer: factory });
    const offerPromise = mesh.createOffer('one');
    await expect(mesh.createOffer('two')).rejects.toThrow(/full/);
    factory.mock.results[0].value.emit('signal', { type: 'offer', sdp: 'first' });
    await offerPromise;
  });

  it('cancels a pending QR offer when the mesh is closed', async () => {
    const { factory } = makeFactory();
    const mesh = new PeerMesh({ role: 'host', createPeer: factory });
    const offerPromise = mesh.createOffer('seat-1');
    mesh.close();
    await expect(offerPromise).rejects.toThrow(/cancelled/);
  });

  it('surfaces WebRTC errors to the pairing UI', async () => {
    const { created, factory } = makeFactory();
    const mesh = new PeerMesh({ role: 'host', createPeer: factory });
    const statuses: Array<{ connected: boolean; error?: string }> = [];
    mesh.onPeerStatus(({ connected, error }) => statuses.push({ connected, error }));
    const offerPromise = mesh.createOffer('seat-1');
    created[0].emit('signal', { type: 'offer', sdp: 'offer' });
    await offerPromise;

    created[0].emit('error', new Error('ICE negotiation failed'));

    expect(statuses).toContainEqual({ connected: false, error: 'ICE negotiation failed' });
    mesh.close();
  });

  it('reports a clear error if an accepted reply never establishes a connection', async () => {
    vi.useFakeTimers();
    try {
      const { created, factory } = makeFactory();
      const mesh = new PeerMesh({
        role: 'host',
        connectionTimeoutMs: 1000,
        createPeer: factory,
      });
      const statuses: Array<{ connected: boolean; error?: string }> = [];
      mesh.onPeerStatus(({ connected, error }) => statuses.push({ connected, error }));
      const offerPromise = mesh.createOffer('seat-1');
      created[0].emit('signal', { type: 'offer', sdp: 'offer' });
      await offerPromise;

      mesh.acceptAnswer({
        version: 1,
        kind: 'answer',
        peerId: 'seat-1',
        signal: { type: 'answer', sdp: 'answer' },
      });
      await vi.advanceTimersByTimeAsync(1000);

      expect(statuses).toContainEqual({
        connected: false,
        error: 'No peer-to-peer connection was established within 1 seconds.',
      });
      expect(created[0].destroy).toHaveBeenCalledOnce();
      mesh.close();
    } finally {
      vi.useRealTimers();
    }
  });

  it('reports a clear error if the joining device never establishes a connection', async () => {
    vi.useFakeTimers();
    try {
      const { created, factory } = makeFactory();
      const mesh = new PeerMesh({
        role: 'peer',
        connectionTimeoutMs: 1000,
        createPeer: factory,
      });
      const statuses: Array<{ connected: boolean; error?: string }> = [];
      mesh.onPeerStatus(({ connected, error }) => statuses.push({ connected, error }));
      const answerPromise = mesh.acceptOffer({
        version: 1,
        kind: 'offer',
        peerId: 'host',
        signal: { type: 'offer', sdp: 'offer' },
      });
      created[0].emit('signal', { type: 'answer', sdp: 'answer' });
      await answerPromise;
      await vi.advanceTimersByTimeAsync(1000);

      expect(statuses).toContainEqual({
        connected: false,
        error: 'No peer-to-peer connection was established within 1 seconds.',
      });
      mesh.close();
    } finally {
      vi.useRealTimers();
    }
  });
});
