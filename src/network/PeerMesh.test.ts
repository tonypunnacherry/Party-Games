import { EventEmitter } from 'events';
import { describe, expect, it, vi } from 'vitest';
import type { Instance as SimplePeer, Options as PeerOptions, SignalData } from 'simple-peer';
import { PeerMesh } from './PeerMesh';

class MockPeer extends EventEmitter {
  connected = false;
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
  it('uses trickle-free host offers with offline ICE by default', async () => {
    const { created, factory } = makeFactory();
    const mesh = new PeerMesh({ role: 'host', createPeer: factory });
    const offerPromise = mesh.createOffer('seat-1');
    expect(factory).toHaveBeenCalledWith(expect.objectContaining({
      initiator: true,
      trickle: false,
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
});
