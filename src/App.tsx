import type { ComponentChildren } from 'preact';
import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { GameBridge } from './engine/GameBridge';
import { LocalSettingsStore } from './engine/LocalSettingsStore';
import { requestWakeLock, SessionStore } from './engine/SessionStore';
import { SeatPinStore } from './engine/SeatPinStore';
import { playLocalFeedback, prepareLocalFeedback } from './engine/feedback';
import type { GeneralLocalSettings } from './engine/LocalSettingsStore';
import type { EngineState, GameSettingValue } from './engine/types';
import { defaultGameSettings, resolveGameSettings } from './engine/settings';
import type { HighCardState } from './games/highCard/game';
import { highCardGame } from './games/highCard/game';
import { HighCardView } from './games/highCard/HighCardView';
import { PeerMesh } from './network/PeerMesh';
import { decodeSignal, encodeSignal } from './network/SignalCodec';
import { HomeScreen } from './ui/HomeScreen';
import type { LobbyPlayer } from './ui/LobbyScreen';
import { LobbyScreen } from './ui/LobbyScreen';
import { PairingModal, type PairingRole } from './ui/PairingModal';
import { PinGate } from './ui/PinGate';
import { SeatTabs } from './ui/SeatTabs';

type Screen = 'home' | 'pairing' | 'lobby' | 'game';
type PairingStep = 'offer' | 'answer' | 'waiting';

interface SavedHostData {
  engineState?: EngineState<HighCardState>;
  seatByToken?: Record<string, string>;
  localSeatIds?: string[];
  gameSettings?: Record<string, GameSettingValue>;
}

interface LobbySeatRequest {
  type: 'lobby-seats';
  tokens: string[];
}

interface LobbyRosterMessage {
  type: 'lobby-roster';
  playerIDs: string[];
  connectedPlayerIDs?: string[];
  localSeatIDs: string[];
  gameStarted: boolean;
  gameSettings?: Record<string, GameSettingValue>;
}

export function App() {
  const sessionRef = useRef<SessionStore | null>(null);
  if (!sessionRef.current) sessionRef.current = new SessionStore();
  const session = sessionRef.current;
  const localSettingsStoreRef = useRef<LocalSettingsStore | null>(null);
  if (!localSettingsStoreRef.current) localSettingsStoreRef.current = new LocalSettingsStore();
  const localSettingsStore = localSettingsStoreRef.current;
  const pinStoreRef = useRef<SeatPinStore | null>(null);
  if (!pinStoreRef.current) pinStoreRef.current = new SeatPinStore();
  const pinStore = pinStoreRef.current;
  const hostOfferOperation = useRef(0);
  const meshRef = useRef<PeerMesh | null>(null);
  const bridgeRef = useRef<GameBridge<HighCardState> | null>(null);
  const seatByPeer = useRef(new Map<string, string[]>());
  const seatByToken = useRef(new Map<string, string>());
  const connectedPeers = useRef(new Set<string>());
  const localSeatIdsRef = useRef<string[]>(['0']);
  const seatTokensRef = useRef<string[]>([]);
  const allPlayerIDsRef = useRef<string[]>(['0']);
  const nextSeat = useRef(1);
  const nextOffer = useRef(1);
  const gameStartedRef = useRef(false);
  const savedRole = session.getLastRole() ?? 'host';
  const savedScreen = session.getLastScreen() ?? 'home';
  const initialScreen: Screen = savedScreen === 'home'
    ? 'home'
    : savedRole === 'join'
      ? 'pairing'
      : savedScreen;
  const restoreOnLoad = useRef({ pending: savedScreen !== 'home', role: savedRole, screen: savedScreen });
  const restoreJoinGame = useRef(savedRole === 'join' && savedScreen === 'game');
  const initialHostSettings = defaultGameSettings(highCardGame.settings?.host);
  const hostGameSettingsRef = useRef(initialHostSettings);
  const [screen, setScreen] = useState<Screen>(initialScreen);
  const [pairingRole, setPairingRole] = useState<PairingRole>(savedRole);
  const [pairingStep, setPairingStep] = useState<PairingStep>('offer');
  const [signal, setSignal] = useState('');
  const [internetMode, setInternetMode] = useState(false);
  const [generalSettings, setGeneralSettings] = useState<GeneralLocalSettings>(() => localSettingsStore.getGeneral());
  const [localGameSettings, setLocalGameSettings] = useState(() =>
    localSettingsStore.getGameSettings(highCardGame.id, highCardGame.settings?.local),
  );
  const [hostGameSettings, setHostGameSettings] = useState(initialHostSettings);
  const [localSeatIds, setLocalSeatIds] = useState<string[]>(['0']);
  const [protectedSeatIds, setProtectedSeatIds] = useState<string[]>(() => pinStore.getProtectedSeatIds());
  const [activeSeatId, setActiveSeatId] = useState<string | null>(null);
  const [pinGateSeatId, setPinGateSeatId] = useState<string | null>(null);
  const [gameState, setGameState] = useState<{
    G: unknown;
    ctx: EngineState<HighCardState>['ctx'];
    revision: number;
  } | null>(null);
  const [players, setPlayers] = useState<LobbyPlayer[]>([{ id: '0', name: 'You', connected: true }]);
  const [error, setError] = useState('');
  const [gameStarted, setGameStarted] = useState(false);
  const [hasSavedGame, setHasSavedGame] = useState(() => {
    const saved = session.getHostSnapshot()?.state as SavedHostData | undefined;
    return Boolean(saved?.engineState);
  });
  const [canResumeSavedGame, setCanResumeSavedGame] = useState(() => {
    const saved = session.getHostSnapshot()?.state as SavedHostData | undefined;
    return isCompatibleHighCardState(saved?.engineState);
  });

  const updateLocalSeats = useCallback((ids: string[]) => {
    localSeatIdsRef.current = ids;
    setLocalSeatIds(ids);
  }, []);

  const refreshHostRoster = useCallback(() => {
    const connectedBySeat = new Map<string, boolean>();
    for (const seatId of localSeatIdsRef.current) connectedBySeat.set(seatId, true);
    for (const [peerId, seatIds] of seatByPeer.current) {
      for (const seatId of seatIds) {
        connectedBySeat.set(seatId, Boolean(connectedBySeat.get(seatId) || connectedPeers.current.has(peerId)));
      }
    }
    for (const seatId of seatByToken.current.values()) {
      if (!connectedBySeat.has(seatId)) connectedBySeat.set(seatId, false);
    }
    const ids = [...connectedBySeat.keys()].sort((a, b) => Number(a) - Number(b));
    allPlayerIDsRef.current = ids;
    const roster = ids.map((id) => ({
      id,
      name: localSeatIdsRef.current.includes(id)
        ? id === localSeatIdsRef.current[0] ? 'Host (you)' : `Local player ${Number(id) + 1}`
        : `Player ${Number(id) + 1}`,
      connected: connectedBySeat.get(id) ?? false,
    }));
    setPlayers(roster);
    return roster;
  }, []);

  const pushLobbyRoster = useCallback(() => {
    const roster = refreshHostRoster();
    const mesh = meshRef.current;
    if (!mesh) return;
    const playerIDs = getRosterPlayerIDs(
      gameStartedRef.current,
      bridgeRef.current?.getRawState() ?? null,
      allPlayerIDsRef.current,
    );
    const connectedPlayerIDs = roster.filter((player) => player.connected).map((player) => player.id);
    for (const [peerId, seatIds] of seatByPeer.current) {
      if (!connectedPeers.current.has(peerId)) continue;
      mesh.send(peerId, {
        type: 'lobby-roster',
        playerIDs,
        connectedPlayerIDs,
        localSeatIDs: seatIds,
        gameStarted: gameStartedRef.current,
        gameSettings: hostGameSettingsRef.current,
      } satisfies LobbyRosterMessage);
    }
  }, [refreshHostRoster]);

  const saveHostRoster = useCallback(() => {
    const priorData = session.getHostSnapshot()?.state as SavedHostData | undefined;
    session.saveHostSnapshot({
      matchId: 'hotspot-high-card',
      state: {
        ...priorData,
        seatByToken: Object.fromEntries(seatByToken.current),
        localSeatIds: localSeatIdsRef.current,
        engineState: bridgeRef.current?.getRawState() ?? priorData?.engineState,
        gameSettings: hostGameSettingsRef.current,
      } satisfies SavedHostData,
    });
  }, [session]);

  const updateHostGameSetting = useCallback((key: string, value: GameSettingValue) => {
    if (gameStartedRef.current) return;
    try {
      const settings = resolveGameSettings(highCardGame.settings?.host, {
        ...hostGameSettingsRef.current,
        [key]: value,
      });
      hostGameSettingsRef.current = settings;
      setHostGameSettings(settings);
      saveHostRoster();
      pushLobbyRoster();
      setError('');
    } catch (cause) {
      setError(errorMessage(cause));
    }
  }, [pushLobbyRoster, saveHostRoster]);

  const updateLocalGameSetting = useCallback((key: string, value: GameSettingValue) => {
    try {
      const settings = resolveGameSettings(highCardGame.settings?.local, {
        ...localGameSettings,
        [key]: value,
      });
      localSettingsStore.saveGameSettings(highCardGame.id, settings);
      setLocalGameSettings(settings);
      setError('');
    } catch (cause) {
      setError(errorMessage(cause));
    }
  }, [localGameSettings, localSettingsStore]);

  const updateGeneralSetting = useCallback((key: keyof GeneralLocalSettings, value: GameSettingValue) => {
    let settings = generalSettings;
    if (key === 'topology' && (value === 'symmetric' || value === 'shared-board')) {
      settings = { ...generalSettings, topology: value };
    } else if (key === 'reduceMotion' && typeof value === 'boolean') {
      settings = { ...generalSettings, reduceMotion: value };
    } else if (key === 'soundHaptics' && typeof value === 'boolean') {
      settings = { ...generalSettings, soundHaptics: value };
    } else if (key === 'theme' && (value === 'system' || value === 'light' || value === 'dark')) {
      settings = { ...generalSettings, theme: value };
    } else {
      setError(`Unsupported device setting "${key}".`);
      return;
    }
    if (key === 'soundHaptics' && value === true) {
      void prepareLocalFeedback().catch((cause: unknown) =>
        setError(`Could not enable sound feedback: ${errorMessage(cause)}`),
      );
    }
    try {
      localSettingsStore.saveGeneral(settings);
      setGeneralSettings(settings);
      setError('');
    } catch (cause) {
      setError(errorMessage(cause));
    }
  }, [generalSettings, localSettingsStore]);

  const closeMesh = useCallback(() => {
    hostOfferOperation.current += 1;
    bridgeRef.current?.stop();
    bridgeRef.current = null;
    meshRef.current?.close();
    meshRef.current = null;
    connectedPeers.current.clear();
  }, []);

  const launchHost = useCallback(async (useInternet: boolean, preserveMesh = false, returnScreen?: Screen) => {
    if (!preserveMesh) closeMesh();
    const operation = ++hostOfferOperation.current;
    setSignal('');
    setPairingStep('offer');
    setScreen('pairing');
    try {
      setError('');
      if (!preserveMesh) {
        const mesh = new PeerMesh({
          role: 'host',
          iceServers: useInternet ? [{ urls: 'stun:stun.l.google.com:19302' }] : [],
        });
        meshRef.current = mesh;
        mesh.onMessage((peerId, message) => {
          if (!isLobbySeatRequest(message)) return;
          const currentSeats = seatByPeer.current.get(peerId) ?? [];
          if (new Set(message.tokens).size !== message.tokens.length) {
            mesh.send(peerId, { type: 'lobby-error', message: 'Each local player needs a unique seat token.' });
            return;
          }
          if (gameStartedRef.current && message.tokens.some((token) => !seatByToken.current.has(token))) {
            mesh.send(peerId, { type: 'lobby-error', message: 'New seats cannot be added after the game starts.' });
            return;
          }
          if (gameStartedRef.current) {
            const currentGameSeats = new Set(
              bridgeRef.current?.getRawState()?.ctx.playOrder ??
              (session.getHostSnapshot()?.state as SavedHostData | undefined)?.engineState?.ctx.playOrder ??
              [],
            );
            const includesUnassignedSeat = message.tokens.some((token, index) => {
              const seatId = seatByToken.current.get(token) ?? currentSeats[index];
              return !seatId || !currentGameSeats.has(seatId);
            });
            if (includesUnassignedSeat) {
              mesh.send(peerId, { type: 'lobby-error', message: 'This seat was not part of the started game.' });
              return;
            }
          }
          const knownSeats = new Set([
            ...localSeatIdsRef.current,
            ...seatByToken.current.values(),
            ...[...seatByPeer.current].flatMap(([otherPeerId, seats]) => otherPeerId === peerId ? [] : seats),
          ]);
          const newSeatCount = message.tokens.filter((token, index) =>
            !seatByToken.current.has(token) && !currentSeats[index],
          ).length;
          if (knownSeats.size + newSeatCount > 8) {
            mesh.send(peerId, { type: 'lobby-error', message: 'A game can have at most 8 player seats.' });
            return;
          }
          const assignedSeats = message.tokens.map((token, index) => {
            const existing = seatByToken.current.get(token) ?? currentSeats[index];
            const seatId = existing ?? String(nextSeat.current++);
            seatByToken.current.set(token, seatId);
            return seatId;
          });
          const claimedByAnotherDevice = [...seatByPeer.current].some(([otherPeerId, seats]) =>
            otherPeerId !== peerId &&
            connectedPeers.current.has(otherPeerId) &&
            seats.some((seat) => assignedSeats.includes(seat)),
          );
          if (claimedByAnotherDevice) {
            mesh.send(peerId, { type: 'lobby-error', message: 'A player seat is already active on another device.' });
            return;
          }
          for (const [otherPeerId, seats] of seatByPeer.current) {
            if (otherPeerId !== peerId) {
              const retained = seats.filter((seat) => !assignedSeats.includes(seat));
              seatByPeer.current.set(otherPeerId, retained);
            }
          }
          seatByPeer.current.set(peerId, assignedSeats);
          if (gameStartedRef.current) bridgeRef.current?.bindPeer(peerId, assignedSeats);
          saveHostRoster();
          pushLobbyRoster();
        });
        mesh.onPeerStatus(({ peerId, connected }) => {
          if (connected) connectedPeers.current.add(peerId);
          else connectedPeers.current.delete(peerId);
          const seatIds = seatByPeer.current.get(peerId);
          if (connected && seatIds?.length && bridgeRef.current) {
            bridgeRef.current.bindPeer(peerId, seatIds);
          }
          pushLobbyRoster();
          if (connected) {
            setScreen((current) => current === 'pairing' ? 'lobby' : current);
          }
        });
      }
      const mesh = meshRef.current;
      if (!mesh) throw new Error('Unable to start the hotspot connection.');
      const offer = await mesh.createOffer(`peer-${nextOffer.current++}`);
      setPairingRole('host');
      setPairingStep('offer');
      setSignal(encodeSignal(offer));
      setScreen(returnScreen ?? 'pairing');
    } catch (cause) {
      if (operation !== hostOfferOperation.current) return;
      setError(errorMessage(cause));
      setScreen('pairing');
    }
  }, [closeMesh, pushLobbyRoster, saveHostRoster, session]);

  const beginHost = useCallback((returnScreen?: Screen) => {
    seatByPeer.current.clear();
    seatByToken.current.clear();
    connectedPeers.current.clear();
    nextSeat.current = 1;
    const saved = session.getHostSnapshot()?.state as SavedHostData | undefined;
    if (saved?.engineState && !isCompatibleHighCardState(saved.engineState)) {
      setHasSavedGame(true);
      setCanResumeSavedGame(false);
      setError('This saved game is from an older version. Start a fresh room to avoid conflicts.');
      setScreen('home');
      return;
    }
    setHasSavedGame(Boolean(saved?.engineState));
    setCanResumeSavedGame(true);
    const savedGameSettings = resolveGameSettings(highCardGame.settings?.host, saved?.gameSettings);
    hostGameSettingsRef.current = savedGameSettings;
    setHostGameSettings(savedGameSettings);
    for (const [token, seat] of Object.entries(saved?.seatByToken ?? {})) {
      seatByToken.current.set(token, seat);
      nextSeat.current = Math.max(nextSeat.current, Number(seat) + 1);
    }
    const hostSeats = saved?.localSeatIds?.length ? saved.localSeatIds : ['0'];
    for (const seat of hostSeats) nextSeat.current = Math.max(nextSeat.current, Number(seat) + 1);
    updateLocalSeats(hostSeats);
    refreshHostRoster();
    gameStartedRef.current = Boolean(saved?.engineState);
    setGameStarted(gameStartedRef.current);
    setPairingRole('host');
    setScreen(returnScreen ?? 'pairing');
    void launchHost(internetMode, false, returnScreen);
  }, [internetMode, launchHost, refreshHostRoster, session, updateLocalSeats]);

  const startFreshRoom = useCallback(() => {
    if (!window.confirm('Start a fresh room? The saved game and player assignments will be discarded.')) return;
    session.clearHostSnapshot();
    setHasSavedGame(false);
    setCanResumeSavedGame(true);
    seatByToken.current.clear();
    seatByPeer.current.clear();
    connectedPeers.current.clear();
    nextSeat.current = 1;
    hostGameSettingsRef.current = defaultGameSettings(highCardGame.settings?.host);
    setHostGameSettings(hostGameSettingsRef.current);
    beginHost();
  }, [beginHost, session]);

  const discardRoom = useCallback(() => {
    if (!window.confirm('End this room and discard its saved game? Connected players will be disconnected.')) return;
    closeMesh();
    session.clearHostSnapshot();
    seatByToken.current.clear();
    seatByPeer.current.clear();
    connectedPeers.current.clear();
    nextSeat.current = 1;
    gameStartedRef.current = false;
    setGameStarted(false);
    setHasSavedGame(false);
    setCanResumeSavedGame(true);
    hostGameSettingsRef.current = defaultGameSettings(highCardGame.settings?.host);
    setHostGameSettings(hostGameSettingsRef.current);
    updateLocalSeats(['0']);
    setPlayers([{ id: '0', name: 'You', connected: true }]);
    setGameState(null);
    setActiveSeatId(null);
    setPinGateSeatId(null);
    setError('');
    setScreen('home');
  }, [closeMesh, session, updateLocalSeats]);

  const configureJoinMesh = useCallback((useInternet: boolean) => {
    const mesh = new PeerMesh({
      role: 'peer',
      iceServers: useInternet ? [{ urls: 'stun:stun.l.google.com:19302' }] : [],
    });
    meshRef.current = mesh;
    mesh.onMessage((_peerId, message) => {
      if (isRecord(message) && message.type === 'lobby-error' && typeof message.message === 'string') {
        setError(message.message);
        return;
      }
      if (!isLobbyRosterMessage(message)) return;
      allPlayerIDsRef.current = message.playerIDs;
      updateLocalSeats(message.localSeatIDs);
      gameStartedRef.current = message.gameStarted;
      setGameStarted(message.gameStarted);
      setPlayers(message.playerIDs.map((id) => ({
        id,
        name: message.localSeatIDs.includes(id)
          ? id === message.localSeatIDs[0] ? 'You' : `Local player ${Number(id) + 1}`
          : id === '0' ? 'Host' : `Player ${Number(id) + 1}`,
        connected: message.connectedPlayerIDs?.includes(id) ?? true,
      })));
      if (message.gameSettings) {
        try {
          const settings = resolveGameSettings(highCardGame.settings?.host, message.gameSettings);
          hostGameSettingsRef.current = settings;
          setHostGameSettings(settings);
        } catch (cause) {
          setError(errorMessage(cause));
        }
      }
      for (let index = 0; index < message.localSeatIDs.length; index += 1) {
        if (!message.localSeatIDs[index].startsWith('pending-')) {
          session.saveSeatId(index, message.localSeatIDs[index]);
        }
      }
    });
    mesh.onPeerStatus(({ connected }) => {
      if (!connected) return;
      setScreen('lobby');
      const tokens = seatTokensRef.current;
      const hostPeerId = session.getHostPeerId();
      if (!hostPeerId) {
        setError('The host pairing information is missing. Please scan the host QR code again.');
        return;
      }
      mesh.send(hostPeerId, { type: 'lobby-seats', tokens } satisfies LobbySeatRequest);
    });
  }, [session, updateLocalSeats]);

  const beginJoin = useCallback(() => {
    closeMesh();
    seatByPeer.current.clear();
    seatTokensRef.current = [session.getOrCreateSeatToken(0)];
    updateLocalSeats(['pending-0']);
    setPlayers([{ id: '0', name: 'Host', connected: true }, { id: 'pending-0', name: 'You', connected: true }]);
    configureJoinMesh(internetMode);
    setPairingRole('join');
    setPairingStep('offer');
    setSignal('');
    setError('');
    gameStartedRef.current = false;
    setGameStarted(false);
    setScreen('pairing');
  }, [closeMesh, configureJoinMesh, internetMode, session, updateLocalSeats]);

  useEffect(() => {
    if (!restoreOnLoad.current.pending) return;
    restoreOnLoad.current.pending = false;
    if (restoreOnLoad.current.role === 'host') {
      beginHost(restoreOnLoad.current.screen);
    } else {
      beginJoin();
    }
  }, [beginHost, beginJoin]);

  const handleScan = useCallback(async (text: string) => {
    try {
      setError('');
      const payload = decodeSignal(text);
      const mesh = meshRef.current;
      if (!mesh) throw new Error('Start pairing before scanning a code.');
      if (pairingRole === 'host') {
        if (payload.kind !== 'answer') {
          throw new Error('This is the host invite code, not the reply code. Paste it in the Join a game tab. Then paste the reply code from that tab here.');
        }
        const saved = session.getHostSnapshot()?.state as SavedHostData | undefined;
        const seat = payload.playerToken
          ? seatByToken.current.get(payload.playerToken) ?? saved?.seatByToken?.[payload.playerToken]
          : undefined;
        const alreadyConnected = seat && [...seatByPeer.current].some(([peerId, seats]) =>
          peerId !== payload.peerId &&
          connectedPeers.current.has(peerId) &&
          seats.includes(seat),
        );
        if (alreadyConnected) {
          mesh.cancelPeer(payload.peerId);
          throw new Error('That player seat is already connected on another device.');
        }
        if (!seat && new Set([...localSeatIdsRef.current, ...seatByToken.current.values()]).size >= 8) {
          mesh.cancelPeer(payload.peerId);
          throw new Error('A game can have at most 8 player seats.');
        }
        const savedGameState = bridgeRef.current?.getRawState() ?? saved?.engineState;
        if (gameStartedRef.current && (!seat || !savedGameState?.ctx.playOrder.includes(seat))) {
          mesh.cancelPeer(payload.peerId);
          throw new Error('This game has already started. Reconnect using a seat that was already in the lobby.');
        }
        const assignedSeat = seat ?? String(nextSeat.current++);
        if (payload.playerToken) seatByToken.current.set(payload.playerToken, assignedSeat);
        seatByPeer.current.set(payload.peerId, [assignedSeat]);
        mesh.acceptAnswer(payload);
        saveHostRoster();
        refreshHostRoster();
        setPairingStep('waiting');
        setSignal('');
        return;
      }

      if (payload.kind !== 'offer') {
        throw new Error('This is a player reply code. Paste the host invite code here instead; the host uses this reply code.');
      }
      const answer = await mesh.acceptOffer(payload);
      const token = seatTokensRef.current[0] ?? session.getOrCreateSeatToken(0);
      seatTokensRef.current = [token];
      setSignal(encodeSignal({ ...answer, playerToken: token }));
      setPairingStep('answer');
      session.saveHostPeerId(payload.peerId);
    } catch (cause) {
      setError(errorMessage(cause));
    }
  }, [pairingRole, refreshHostRoster, saveHostRoster, session]);

  const handleModeChange = useCallback((enabled: boolean) => {
    if (pairingRole === 'host' && [...connectedPeers.current].length > 0) {
      setError('Connection mode is set for the whole room. Keep using the selected mode for new players.');
      return;
    }
    setInternetMode(enabled);
    if (pairingRole === 'host' && screen === 'pairing') void launchHost(enabled);
    if (pairingRole === 'join' && screen === 'pairing' && pairingStep === 'offer') {
      meshRef.current?.close();
      configureJoinMesh(enabled);
    }
  }, [configureJoinMesh, launchHost, pairingRole, pairingStep, screen]);

  const addPlayerDevice = useCallback(() => {
    if (pairingRole !== 'host' || !meshRef.current) return;
    setError('');
    setScreen('pairing');
    setPairingStep('offer');
    void launchHost(internetMode, true);
  }, [internetMode, launchHost, pairingRole]);

  const addLocalSeat = useCallback(() => {
    if (gameStartedRef.current) return;
    if (pairingRole === 'host') {
      if (allPlayerIDsRef.current.length >= 8) {
        setError('A game can have at most 8 player seats.');
        return;
      }
      const seatId = String(nextSeat.current++);
      const seats = [...localSeatIdsRef.current, seatId];
      updateLocalSeats(seats);
      refreshHostRoster();
      pushLobbyRoster();
      saveHostRoster();
      return;
    }
    if (allPlayerIDsRef.current.length >= 8 || seatTokensRef.current.length >= 8) {
      setError('A game can have at most 8 player seats.');
      return;
    }
    const seatIndex = seatTokensRef.current.length;
    const token = session.getOrCreateSeatToken(seatIndex);
    seatTokensRef.current = [...seatTokensRef.current, token];
    updateLocalSeats([...localSeatIdsRef.current, `pending-${seatIndex}`]);
    const hostPeerId = session.getHostPeerId();
    if (!meshRef.current || !hostPeerId) {
      setError('This device is not connected to the host.');
      return;
    }
    meshRef.current.send(hostPeerId, { type: 'lobby-seats', tokens: seatTokensRef.current });
  }, [pairingRole, pushLobbyRoster, refreshHostRoster, saveHostRoster, session, updateLocalSeats]);

  const startGame = useCallback(() => {
    try {
      const saved = session.getHostSnapshot()?.state as SavedHostData | undefined;
      const playerOrder = pairingRole === 'host'
        ? saved?.engineState?.ctx.playOrder ?? players.filter((player) => player.connected).map((player) => player.id)
        : allPlayerIDsRef.current.filter((id) => !id.startsWith('pending-'));
      if (playerOrder.length < 2) throw new Error('Add another player seat before starting.');
      const mesh = meshRef.current;
      if (!mesh) throw new Error('The game transport is unavailable. Reopen the lobby and try again.');
      bridgeRef.current?.stop();
      const firstLocalSeat = localSeatIdsRef.current.find((id) => !id.startsWith('pending-'));
      if (!firstLocalSeat) throw new Error('This device has no assigned player seats yet.');
      const bridge = new GameBridge({
        game: highCardGame,
        transport: mesh,
        numPlayers: playerOrder.length,
        playerID: firstLocalSeat,
        isHost: pairingRole === 'host',
        hostPeerId: session.getHostPeerId() ?? 'host',
        playOrder: playerOrder,
        initialState: pairingRole === 'host' ? saved?.engineState : undefined,
        settings: pairingRole === 'host' ? hostGameSettingsRef.current : undefined,
      });
      bridgeRef.current = bridge;
      if (pairingRole === 'host') {
        for (const [peerId, seatIds] of seatByPeer.current) {
          if (connectedPeers.current.has(peerId)) bridge.bindPeer(peerId, seatIds);
        }
      }
      bridge.onError((cause) => setError(cause.message));
      bridge.subscribe((state) => {
        setGameState(state);
        if (pairingRole === 'host') {
          const priorData = session.getHostSnapshot()?.state as SavedHostData | undefined;
          session.saveHostSnapshot({
            matchId: 'hotspot-high-card',
            state: {
              ...priorData,
              engineState: bridge.getRawState() ?? undefined,
              seatByToken: Object.fromEntries(seatByToken.current),
              localSeatIds: localSeatIdsRef.current,
              gameSettings: hostGameSettingsRef.current,
            } satisfies SavedHostData,
          });
          setHasSavedGame(true);
          setCanResumeSavedGame(true);
        } else {
          localSeatIdsRef.current.forEach((seatId, index) => {
            if (!seatId.startsWith('pending-')) session.saveSeatId(index, seatId);
          });
        }
      });
      gameStartedRef.current = true;
      setGameStarted(true);
      pushLobbyRoster();
      setError('');
      setScreen('game');
      if (pinStore.hasPin(firstLocalSeat)) {
        setActiveSeatId(null);
        setPinGateSeatId(firstLocalSeat);
      } else {
        setActiveSeatId(firstLocalSeat);
        setPinGateSeatId(null);
      }
    } catch (cause) {
      setError(errorMessage(cause));
    }
  }, [pairingRole, pinStore, players, pushLobbyRoster, session]);

  useEffect(() => {
    if (screen === 'game' && pairingRole === 'host' && gameStartedRef.current && !bridgeRef.current) {
      startGame();
    }
  }, [pairingRole, screen, startGame]);

  useEffect(() => {
    if (
      screen === 'lobby' &&
      pairingRole === 'join' &&
      gameStarted &&
      restoreJoinGame.current
    ) {
      restoreJoinGame.current = false;
      startGame();
    }
  }, [gameStarted, pairingRole, screen, startGame]);

  const selectSeat = useCallback((seatId: string) => {
    if (pinStore.hasPin(seatId)) {
      setActiveSeatId(null);
      setPinGateSeatId(seatId);
      setError('');
      return;
    }
    bridgeRef.current?.setPlayerID(seatId);
    setActiveSeatId(seatId);
    setPinGateSeatId(null);
    setError('');
  }, [pinStore]);

  const unlockSeat = useCallback(async (pin: string) => {
    if (!pinGateSeatId) return;
    try {
      if (!await pinStore.verifyPin(pinGateSeatId, pin)) {
        setError('That PIN did not match. Try again.');
        return;
      }
      bridgeRef.current?.setPlayerID(pinGateSeatId);
      setActiveSeatId(pinGateSeatId);
      setPinGateSeatId(null);
      setError('');
    } catch (cause) {
      setError(errorMessage(cause));
    }
  }, [pinGateSeatId, pinStore]);

  const setSeatPin = useCallback((seatId: string, pin: string) => {
    void pinStore.setPin(seatId, pin)
      .then(() => {
        setProtectedSeatIds(pinStore.getProtectedSeatIds());
        setError('');
      })
      .catch((cause: unknown) => setError(errorMessage(cause)));
  }, [pinStore]);

  const removeSeatPin = useCallback((seatId: string) => {
    pinStore.removePin(seatId);
    setProtectedSeatIds(pinStore.getProtectedSeatIds());
    setError('');
  }, [pinStore]);

  const pairScan = useCallback((text: string) => { void handleScan(text); }, [handleScan]);

  useEffect(() => {
    if (screen !== 'game') return;
    let active = true;
    let releaseLock: (() => Promise<void>) | undefined;
    void requestWakeLock()
      .then((release) => {
        if (!active) {
          if (release) void release();
          return;
        }
        releaseLock = release;
      })
      .catch((cause: unknown) => setError(`Screen wake lock unavailable: ${errorMessage(cause)}`));
    return () => {
      active = false;
      if (releaseLock) void releaseLock().catch(() => undefined);
    };
  }, [screen]);

  useEffect(() => {
    if (screen !== 'game' || pairingRole !== 'host' || gameState?.ctx.phase !== 'reveal') return;
    const timer = setTimeout(() => bridgeRef.current?.hostMove('0', 'nextRound'), 2800);
    return () => clearTimeout(timer);
  }, [gameState?.ctx.phase, pairingRole, screen]);

  useEffect(() => {
    document.documentElement.dataset.theme = generalSettings.theme;
    document.documentElement.dataset.reduceMotion = String(generalSettings.reduceMotion);
  }, [generalSettings.reduceMotion, generalSettings.theme]);

  useEffect(() => {
    session.saveLastScreen(screen);
    session.saveLastRole(pairingRole);
  }, [pairingRole, screen, session]);

  useEffect(() => {
    if (
      screen === 'game' &&
      generalSettings.soundHaptics &&
      gameState?.ctx.phase === 'reveal'
    ) {
      playLocalFeedback();
    }
  }, [gameState?.ctx.gameover, gameState?.revision, generalSettings.soundHaptics, screen]);

  if (screen === 'home') {
    return (
      <HomeScreen
        onHost={beginHost}
        onStartFresh={startFreshRoom}
        onJoin={beginJoin}
        hasSavedGame={hasSavedGame}
        canResumeSavedGame={canResumeSavedGame}
      />
    );
  }
  const leaveRoom = () => {
    closeMesh();
    setScreen('home');
  };
  let roomContent: ComponentChildren;
  if (screen === 'pairing') {
    roomContent = (
      <PairingModal
        role={pairingRole}
        signal={signal}
        step={pairingStep}
        internetMode={internetMode}
        modeDisabled={pairingRole === 'host'
          ? connectedPeers.current.size > 0 || pairingStep === 'waiting'
          : pairingStep !== 'offer'}
        error={error}
        onModeChange={handleModeChange}
        onScan={pairScan}
        onClose={() => {
          if (connectedPeers.current.size > 0) setScreen('lobby');
          else {
            closeMesh();
            setScreen('home');
          }
        }}
        onContinue={() => setScreen('lobby')}
      />
    );
  } else if (screen === 'lobby') {
    roomContent = (
      <LobbyScreen
        players={players}
        localSeatIds={localSeatIds}
        protectedSeatIds={protectedSeatIds}
        gameName="High Card"
        hostSettingDefinitions={highCardGame.settings?.host ?? []}
        hostGameSettings={hostGameSettings}
        localSettingDefinitions={highCardGame.settings?.local ?? []}
        localGameSettings={localGameSettings}
        generalSettings={generalSettings}
        onHostSettingChange={updateHostGameSetting}
        onLocalSettingChange={updateLocalGameSetting}
        onGeneralSettingChange={updateGeneralSetting}
        onAddPlayer={addPlayerDevice}
        onAddLocalSeat={addLocalSeat}
        onSetPin={setSeatPin}
        onRemovePin={removeSeatPin}
        onStart={startGame}
        onDiscardRoom={discardRoom}
        isHost={pairingRole === 'host'}
        canAddSeats={!gameStarted}
        canJoinGame={gameStarted}
        error={error}
      />
    );
  } else {
    roomContent = (
      <section class="game-screen">
        {error && !pinGateSeatId && <p class="error-message" role="alert">{error}</p>}
        <SeatTabs
          seatIds={localSeatIds.filter((id) => !id.startsWith('pending-'))}
          activeSeatId={activeSeatId}
          protectedSeatIds={protectedSeatIds}
          onSelect={selectSeat}
        />
        {pinGateSeatId ? (
          <PinGate
            seatId={pinGateSeatId}
            error={error}
            onUnlock={(pin) => { void unlockSeat(pin); }}
            onBack={() => { setPinGateSeatId(null); setActiveSeatId(null); setScreen('lobby'); }}
          />
        ) : gameState && activeSeatId ? (
          <HighCardView
            G={gameState.G as HighCardState & { hands: Record<string, number[] | number> }}
            ctx={gameState.ctx}
            playerID={activeSeatId}
            topology={generalSettings.topology}
            cardStyle={String(localGameSettings.cardStyle ?? 'classic')}
            onPlay={() => bridgeRef.current?.move('playCard')}
          />
        ) : (
          <p class="muted">Getting the game ready…</p>
        )}
        <button class="text-button game-lobby-link" onClick={() => {
          setActiveSeatId(null);
          setPinGateSeatId(null);
          setScreen('lobby');
        }}>Back to lobby</button>
      </section>
    );
  }

  const roomStage = screen === 'pairing' ? 0 : screen === 'lobby' ? 1 : 2;
  return (
    <main class="room-shell">
      <header class="room-header">
        <div class="room-brand">
          <span aria-hidden="true">🎉</span>
          <div><strong>Party Games</strong><small>High Card · {pairingRole === 'host' ? 'Host room' : 'Joining'}</small></div>
        </div>
        <button class="text-button room-leave-button" onClick={leaveRoom}>Leave room</button>
      </header>
      <nav class="room-stepper" aria-label="Room progress">
        {['Connect', 'Lobby', 'Play'].map((label, index) => (
          <div class={`room-step ${index === roomStage ? 'active' : ''} ${index < roomStage ? 'complete' : ''}`} key={label}>
            <span>{index < roomStage ? '✓' : index + 1}</span>
            <strong>{label}</strong>
          </div>
        ))}
      </nav>
      <section class={`room-content room-content-${screen}`}>
        {roomContent}
      </section>
    </main>
  );
}

function isLobbySeatRequest(value: unknown): value is LobbySeatRequest {
  return isRecord(value) &&
    value.type === 'lobby-seats' &&
    Array.isArray(value.tokens) &&
    value.tokens.length > 0 &&
    value.tokens.length <= 8 &&
    value.tokens.every((token) => typeof token === 'string' && token.length > 0);
}

function isLobbyRosterMessage(value: unknown): value is LobbyRosterMessage {
  return isRecord(value) &&
    value.type === 'lobby-roster' &&
    typeof value.gameStarted === 'boolean' &&
    Array.isArray(value.playerIDs) &&
    value.playerIDs.every((id) => typeof id === 'string') &&
    (value.connectedPlayerIDs === undefined ||
      (Array.isArray(value.connectedPlayerIDs) &&
        value.connectedPlayerIDs.every((id) => typeof id === 'string'))) &&
    Array.isArray(value.localSeatIDs) &&
    value.localSeatIDs.every((id) => typeof id === 'string') &&
    (value.gameSettings === undefined || isGameSettings(value.gameSettings));
}

function isGameSettings(value: unknown): value is Record<string, GameSettingValue> {
  return isRecord(value) &&
    Object.values(value).every((setting) =>
      typeof setting === 'string' ||
      typeof setting === 'boolean' ||
      (typeof setting === 'number' && Number.isFinite(setting)),
    );
}

function isCompatibleHighCardState(value: unknown): value is EngineState<HighCardState> {
  if (!isRecord(value) || !isRecord(value.G) || !isRecord(value.ctx)) return false;
  const game = value.G;
  const context = value.ctx;
  const playOrder = context.playOrder;
  const hands = game.hands;
  const played = game.played;
  const scores = game.scores;
  if (
    !Array.isArray(playOrder) ||
    !playOrder.every((id) => typeof id === 'string') ||
    !isRecord(hands) ||
    !isRecord(played) ||
    !isRecord(scores) ||
    !Array.isArray(game.roundWinners) ||
    !game.roundWinners.every((id) => typeof id === 'string') ||
    !Array.isArray(game.matchWinners) ||
    !game.matchWinners.every((id) => typeof id === 'string')
  ) return false;
  const rounds = game.totalRounds;
  const round = game.round;
  return value.revision !== undefined &&
    typeof value.revision === 'number' &&
    (context.phase === 'play' || context.phase === 'reveal') &&
    typeof rounds === 'number' &&
    [3, 5, 7, 13].includes(rounds) &&
    typeof round === 'number' &&
    Number.isInteger(round) &&
    round >= 1 &&
    round <= rounds &&
    playOrder.length >= 2 &&
    playOrder.every((id) =>
      Array.isArray(hands[id]) &&
      Object.hasOwn(played, id) &&
      (played[id] === null || typeof played[id] === 'number') &&
      typeof scores[id] === 'number',
    );
}

function getRosterPlayerIDs(
  gameStarted: boolean,
  state: EngineState<HighCardState> | null,
  fallback: string[],
): string[] {
  return gameStarted && state ? state.ctx.playOrder : fallback;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function errorMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : 'Something unexpected happened. Please try again.';
}
