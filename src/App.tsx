import type { ComponentChildren } from 'preact';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { LocalSettingsStore } from './engine/LocalSettingsStore';
import { requestWakeLock, SessionStore } from './engine/SessionStore';
import { SeatPinStore } from './engine/SeatPinStore';
import { playLocalFeedback, prepareLocalFeedback } from './engine/feedback';
import type { GeneralLocalSettings } from './engine/LocalSettingsStore';
import type { EngineState, GameSettingValue } from './engine/types';
import { defaultGameSettings, resolveGameSettings } from './engine/settings';
import { defaultGameId, findGameRuntime, gameCatalog, getGameRuntime } from './games/catalog';
import type { RuntimeBridge, RuntimeGameState } from './games/runtime';
import { PeerMesh } from './network/PeerMesh';
import { getNetworkProfile, iceServersForProfile } from './network/connectionManager';
import { decodeSignal, encodeSignalUrl } from './network/SignalCodec';
import { isConnectionInfo } from './network/types';
import type { ConnectionInfo } from './network/types';
import { HomeScreen } from './ui/HomeScreen';
import type { LobbyPlayer } from './ui/LobbyScreen';
import { LobbyScreen } from './ui/LobbyScreen';
import { PairingModal, type PairingRole } from './ui/PairingModal';
import { PinGate } from './ui/PinGate';
import { SeatRevealGate } from './ui/SeatRevealGate';
import { SeatHandoff } from './ui/SeatHandoff';
import { TurnFeedback } from './ui/TurnFeedback';
import { SeatTabs } from './ui/SeatTabs';
import { playerDisplayName } from './ui/playerNames';

type Screen = 'home' | 'pairing' | 'lobby' | 'game';
type PairingStep = 'offer' | 'answer' | 'waiting';
const MAX_PLAYER_SEATS = 10;

interface SavedHostData {
  gameId?: string;
  engineState?: EngineState<unknown>;
  seatByToken?: Record<string, string>;
  localSeatIds?: string[];
  gameSettings?: Record<string, GameSettingValue>;
  playerNames?: Record<string, string>;
}

interface LobbySeatRequest {
  type: 'lobby-seats';
  tokens: string[];
}

interface LobbyRosterMessage {
  type: 'lobby-roster';
  gameId: string;
  playerIDs: string[];
  connectedPlayerIDs?: string[];
  connectionLostPlayerIDs?: string[];
  connectionInfoBySeat?: Record<string, ConnectionInfo>;
  localSeatIDs: string[];
  gameStarted: boolean;
  gameSettings?: Record<string, GameSettingValue>;
  playerNames?: Record<string, string>;
}

interface LobbyNameMessage {
  type: 'lobby-name';
  seatId: string;
  name: string;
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
  const bridgeRef = useRef<RuntimeBridge | null>(null);
  const seatByPeer = useRef(new Map<string, string[]>());
  const seatByToken = useRef(new Map<string, string>());
  const connectedPeers = useRef(new Set<string>());
  const connectionLostSeats = useRef(new Set<string>());
  const connectionInfoByPeer = useRef(new Map<string, ConnectionInfo>());
  const localSeatIdsRef = useRef<string[]>(['0']);
  const playerNamesRef = useRef<Record<string, string>>({});
  const seatTokensRef = useRef<string[]>([]);
  const allPlayerIDsRef = useRef<string[]>(['0']);
  const nextSeat = useRef(1);
  const nextOffer = useRef(1);
  const gameStartedRef = useRef(false);
  const feedbackRevision = useRef(-1);
  const previousTurnSeat = useRef<string | null>(null);
  const savedRole = session.getLastRole() ?? 'host';
  const savedScreen = session.getLastScreen() ?? 'home';
  const initialScreen: Screen = savedScreen === 'home'
    ? 'home'
    : savedRole === 'join'
      ? 'pairing'
      : savedScreen === 'game'
        ? 'lobby'
      : savedScreen;
  const restoreOnLoad = useRef({ pending: savedScreen !== 'home', role: savedRole });
  const initialSnapshot = session.getHostSnapshot();
  const initialSavedData = initialSnapshot?.state as SavedHostData | undefined;
  const initialGameId = [initialSavedData?.gameId, initialSnapshot?.matchId]
    .find((id): id is string => Boolean(id && findGameRuntime(id))) ?? defaultGameId;
  const [selectedGameId, setSelectedGameId] = useState(initialGameId);
  const selectedGameIdRef = useRef(initialGameId);
  const selectedGame = getGameRuntime(selectedGameId);
  const initialHostSettings = defaultGameSettings(selectedGame.settings.host);
  const hostGameSettingsRef = useRef(initialHostSettings);
  const [screen, setScreen] = useState<Screen>(initialScreen);
  const [pairingRole, setPairingRole] = useState<PairingRole>(savedRole);
  const [pairingStep, setPairingStep] = useState<PairingStep>('offer');
  const [signal, setSignal] = useState('');
  const [generalSettings, setGeneralSettings] = useState<GeneralLocalSettings>(() => localSettingsStore.getGeneral());
  const [localGameSettings, setLocalGameSettings] = useState(() =>
    localSettingsStore.getGameSettings(selectedGame.id, selectedGame.settings.local),
  );
  const [hostGameSettings, setHostGameSettings] = useState(initialHostSettings);
  const [localSeatIds, setLocalSeatIds] = useState<string[]>(['0']);
  const [playerNames, setPlayerNames] = useState<Record<string, string>>(() =>
    isPlayerNames(initialSavedData?.playerNames) ? initialSavedData.playerNames : {},
  );
  const [protectedSeatIds, setProtectedSeatIds] = useState<string[]>(() => pinStore.getProtectedSeatIds());
  const [activeSeatId, setActiveSeatId] = useState<string | null>(null);
  const [pinGateSeatId, setPinGateSeatId] = useState<string | null>(null);
  const [revealGateSeatId, setRevealGateSeatId] = useState<string | null>(null);
  const [handoffSeatId, setHandoffSeatId] = useState<string | null>(null);
  const [pendingHandoffSeatId, setPendingHandoffSeatId] = useState<string | null>(null);
  const [gameState, setGameState] = useState<RuntimeGameState | null>(null);
  const [players, setPlayers] = useState<LobbyPlayer[]>([{ id: '0', name: 'You', connected: true }]);
  const [error, setError] = useState('');
  const [gameStarted, setGameStarted] = useState(false);
  const [hasSavedGame, setHasSavedGame] = useState(() => {
    const saved = initialSnapshot?.state as SavedHostData | undefined;
    return Boolean(saved?.engineState);
  });
  const [canResumeSavedGame, setCanResumeSavedGame] = useState(() => {
    const saved = initialSnapshot?.state as SavedHostData | undefined;
    return getGameRuntime(initialGameId).isCompatibleState(saved?.engineState);
  });
  const incomingSignalIds = useRef(new Set<string>());

  selectedGameIdRef.current = selectedGameId;
  playerNamesRef.current = playerNames;

  useEffect(() => {
    void getNetworkProfile();
  }, []);

  const updateLocalSeats = useCallback((ids: string[]) => {
    localSeatIdsRef.current = ids;
    setLocalSeatIds(ids);
  }, []);

  const refreshHostRoster = useCallback(() => {
    const connectedBySeat = new Map<string, boolean>();
    const connectionInfoBySeat = new Map<string, ConnectionInfo>();
    for (const seatId of localSeatIdsRef.current) connectedBySeat.set(seatId, true);
    for (const [peerId, seatIds] of seatByPeer.current) {
      const connected = connectedPeers.current.has(peerId);
      for (const seatId of seatIds) {
        connectedBySeat.set(seatId, Boolean(connectedBySeat.get(seatId) || connected));
        const connectionInfo = connectionInfoByPeer.current.get(peerId);
        if (connected && connectionInfo) connectionInfoBySeat.set(seatId, connectionInfo);
      }
    }
    for (const seatId of seatByToken.current.values()) {
      if (!connectedBySeat.has(seatId)) connectedBySeat.set(seatId, false);
    }
    const ids = [...connectedBySeat.keys()].sort((a, b) => Number(a) - Number(b));
    allPlayerIDsRef.current = ids;
    const roster = ids.map((id) => ({
      id,
      name: playerNamesRef.current[id] || defaultLobbyPlayerName(id, localSeatIdsRef.current, 'host'),
      connected: connectedBySeat.get(id) ?? false,
      connectionLost: connectionLostSeats.current.has(id),
      connectionInfo: connectionInfoBySeat.get(id),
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
    const connectionLostPlayerIDs = roster.filter((player) => player.connectionLost).map((player) => player.id);
    const connectionInfoBySeat = Object.fromEntries(
      roster.flatMap((player) => player.connected && player.connectionInfo
        ? [[player.id, player.connectionInfo] as const]
        : []),
    );
    for (const [peerId, seatIds] of seatByPeer.current) {
      if (!connectedPeers.current.has(peerId)) continue;
      mesh.send(peerId, {
        type: 'lobby-roster',
        gameId: selectedGameIdRef.current,
        playerIDs,
        connectedPlayerIDs,
        connectionLostPlayerIDs,
        connectionInfoBySeat,
        localSeatIDs: seatIds,
        gameStarted: gameStartedRef.current,
        gameSettings: hostGameSettingsRef.current,
        playerNames: playerNamesRef.current,
      } satisfies LobbyRosterMessage);
    }
  }, [refreshHostRoster]);

  const saveHostRoster = useCallback(() => {
    const priorData = session.getHostSnapshot()?.state as SavedHostData | undefined;
    session.saveHostSnapshot({
      matchId: selectedGameIdRef.current,
      state: {
        ...priorData,
        gameId: selectedGameIdRef.current,
        seatByToken: Object.fromEntries(seatByToken.current),
        localSeatIds: localSeatIdsRef.current,
        engineState: bridgeRef.current?.getRawState() ?? priorData?.engineState,
        gameSettings: hostGameSettingsRef.current,
        playerNames: playerNamesRef.current,
      } satisfies SavedHostData,
    });
  }, [session]);

  const updatePlayerName = useCallback((seatId: string, value: string) => {
    if (seatId.startsWith('pending-')) return;
    const name = value.trim().slice(0, 24);
    if (pairingRole === 'host') {
      playerNamesRef.current = { ...playerNamesRef.current };
      if (name) playerNamesRef.current[seatId] = name;
      else delete playerNamesRef.current[seatId];
      setPlayerNames(playerNamesRef.current);
      setPlayers((current) => current.map((player) => player.id === seatId
        ? { ...player, name: name || defaultLobbyPlayerName(seatId, localSeatIdsRef.current, 'host') }
        : player));
      saveHostRoster();
      pushLobbyRoster();
      return;
    }
    if (!localSeatIdsRef.current.includes(seatId)) return;
    const hostPeerId = session.getHostPeerId();
    if (!meshRef.current || !hostPeerId) {
      setError('This device is not connected to the host.');
      return;
    }
    meshRef.current.send(hostPeerId, {
      type: 'lobby-name',
      seatId,
      name,
    } satisfies LobbyNameMessage);
  }, [pairingRole, pushLobbyRoster, saveHostRoster, session]);

  const updateHostGameSetting = useCallback((key: string, value: GameSettingValue) => {
    if (gameStartedRef.current) return;
    try {
      const settings = resolveGameSettings(getGameRuntime(selectedGameIdRef.current).settings.host, {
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
      const currentGame = getGameRuntime(selectedGameIdRef.current);
      const settings = resolveGameSettings(currentGame.settings.local, {
        ...localGameSettings,
        [key]: value,
      });
      localSettingsStore.saveGameSettings(currentGame.id, settings);
      setLocalGameSettings(settings);
      setError('');
    } catch (cause) {
      setError(errorMessage(cause));
    }
  }, [localGameSettings, localSettingsStore]);

  const updateSelectedGame = useCallback((gameId: string) => {
    if (gameStartedRef.current) return;
    const game = findGameRuntime(gameId);
    if (!game) {
      setError(`Unknown game: ${gameId}.`);
      return;
    }
    if (allPlayerIDsRef.current.length > game.maxPlayers) {
      setError(`${game.name} supports at most ${game.maxPlayers} players. Remove extra seats before choosing it.`);
      return;
    }
    const hostSettings = defaultGameSettings(game.settings.host);
    const localSettings = localSettingsStore.getGameSettings(game.id, game.settings.local);
    selectedGameIdRef.current = game.id;
    hostGameSettingsRef.current = hostSettings;
    setSelectedGameId(game.id);
    setHostGameSettings(hostSettings);
    setLocalGameSettings(localSettings);
    saveHostRoster();
    pushLobbyRoster();
    setError('');
  }, [localSettingsStore, pushLobbyRoster, saveHostRoster]);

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
    connectionInfoByPeer.current.clear();
    connectionLostSeats.current.clear();
  }, []);

  const launchHost = useCallback(async (preserveMesh = false, returnScreen?: Screen) => {
    if (!preserveMesh) closeMesh();
    const operation = ++hostOfferOperation.current;
    setSignal('');
    setPairingStep('offer');
    setScreen('pairing');
    try {
      setError('');
      if (!preserveMesh) {
        const networkProfile = await getNetworkProfile();
        const mesh = new PeerMesh({
          role: 'host',
          iceServers: iceServersForProfile(networkProfile),
        });
        meshRef.current = mesh;
        mesh.onMessage((peerId, message) => {
          if (isLobbyNameMessage(message)) {
            const ownedSeats = seatByPeer.current.get(peerId) ?? [];
            if (!ownedSeats.includes(message.seatId)) {
              mesh.send(peerId, { type: 'lobby-error', message: 'You can only change the name of a seat on your device.' });
              return;
            }
            const name = message.name.trim();
            playerNamesRef.current = { ...playerNamesRef.current };
            if (name) playerNamesRef.current[message.seatId] = name;
            else delete playerNamesRef.current[message.seatId];
            setPlayerNames(playerNamesRef.current);
            saveHostRoster();
            pushLobbyRoster();
            return;
          }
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
          const maxPlayers = getGameRuntime(selectedGameIdRef.current).maxPlayers;
          if (knownSeats.size + newSeatCount > maxPlayers) {
            mesh.send(peerId, { type: 'lobby-error', message: `This game supports at most ${maxPlayers} player seats.` });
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
          for (const seatId of assignedSeats) connectionLostSeats.current.delete(seatId);
          if (gameStartedRef.current) bridgeRef.current?.bindPeer(peerId, assignedSeats);
          saveHostRoster();
          pushLobbyRoster();
        });
        mesh.onPeerStatus(({ peerId, connected, error: peerError, connectionInfo }) => {
          const wasConnected = connectedPeers.current.has(peerId);
          if (connected) {
            connectedPeers.current.add(peerId);
            if (connectionInfo) connectionInfoByPeer.current.set(peerId, connectionInfo);
            for (const seatId of seatByPeer.current.get(peerId) ?? []) {
              connectionLostSeats.current.delete(seatId);
            }
          } else {
            if (connectedPeers.current.has(peerId)) {
              for (const seatId of seatByPeer.current.get(peerId) ?? []) {
                connectionLostSeats.current.add(seatId);
              }
            }
            connectedPeers.current.delete(peerId);
            connectionInfoByPeer.current.delete(peerId);
          }
          if (peerError) {
            setError(connected
              ? connectionFailureMessage(peerError)
              : connectionLostMessage(peerError, wasConnected));
          }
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
      setSignal(encodeSignalUrl(offer));
      setScreen(returnScreen ?? 'pairing');
    } catch (cause) {
      if (operation !== hostOfferOperation.current) return;
      setError(errorMessage(cause));
      setScreen('pairing');
    }
  }, [closeMesh, pushLobbyRoster, saveHostRoster, session]);

  const beginHost = useCallback(() => {
    seatByPeer.current.clear();
    seatByToken.current.clear();
    connectedPeers.current.clear();
    connectionLostSeats.current.clear();
    connectionInfoByPeer.current.clear();
    nextSeat.current = 1;
    const snapshot = session.getHostSnapshot();
    const saved = snapshot?.state as SavedHostData | undefined;
    const restoredNames = isPlayerNames(saved?.playerNames) ? saved.playerNames : {};
    playerNamesRef.current = restoredNames;
    setPlayerNames(restoredNames);
    const savedGameId = saved?.gameId ?? snapshot?.matchId;
    const savedGame = savedGameId ? findGameRuntime(savedGameId) : undefined;
    if (saved?.engineState && (!savedGame || !savedGame.isCompatibleState(saved.engineState))) {
      setHasSavedGame(true);
      setCanResumeSavedGame(false);
      setError('This saved game is from an older version. Start a fresh room to avoid conflicts.');
      setScreen('home');
      return;
    }
    if (saved?.engineState && savedGame && savedGame.id !== selectedGameIdRef.current) {
      setError('Resume the saved game with its original game selection, or start a fresh room.');
      setScreen('home');
      return;
    }
    setHasSavedGame(Boolean(saved?.engineState));
    setCanResumeSavedGame(true);
    const selected = findGameRuntime(savedGame?.id ?? selectedGameIdRef.current);
    if (!selected) {
      setError('The selected game is unavailable. Choose another game and try again.');
      setScreen('home');
      return;
    }
    selectedGameIdRef.current = selected.id;
    setSelectedGameId(selected.id);
    const savedGameSettings = resolveGameSettings(selected.settings.host, saved?.gameSettings);
    hostGameSettingsRef.current = savedGameSettings;
    setHostGameSettings(savedGameSettings);
    setLocalGameSettings(localSettingsStore.getGameSettings(selected.id, selected.settings.local));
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
    const restoredScreen = saved?.engineState ? 'lobby' : undefined;
    setScreen(restoredScreen ?? 'pairing');
    void launchHost(false, restoredScreen);
  }, [launchHost, localSettingsStore, refreshHostRoster, session, updateLocalSeats]);

  const startFreshRoom = useCallback(() => {
    if (!window.confirm('Start a fresh room? The saved game and player assignments will be discarded.')) return;
    session.clearHostSnapshot();
    setHasSavedGame(false);
    setCanResumeSavedGame(true);
    seatByToken.current.clear();
    seatByPeer.current.clear();
    connectedPeers.current.clear();
    connectionLostSeats.current.clear();
    connectionInfoByPeer.current.clear();
    nextSeat.current = 1;
    hostGameSettingsRef.current = defaultGameSettings(selectedGame.settings.host);
    setHostGameSettings(hostGameSettingsRef.current);
    beginHost();
  }, [beginHost, selectedGame.settings.host, session]);

  const discardRoom = useCallback(() => {
    if (!window.confirm('End this room and discard its saved game? Connected players will be disconnected.')) return;
    closeMesh();
    session.clearHostSnapshot();
    seatByToken.current.clear();
    seatByPeer.current.clear();
    connectedPeers.current.clear();
    nextSeat.current = 1;
    playerNamesRef.current = {};
    setPlayerNames({});
    gameStartedRef.current = false;
    setGameStarted(false);
    setHasSavedGame(false);
    setCanResumeSavedGame(true);
    hostGameSettingsRef.current = defaultGameSettings(selectedGame.settings.host);
    setHostGameSettings(hostGameSettingsRef.current);
    updateLocalSeats(['0']);
    setPlayers([{ id: '0', name: 'You', connected: true }]);
    setGameState(null);
    setActiveSeatId(null);
    setPinGateSeatId(null);
    setRevealGateSeatId(null);
    setHandoffSeatId(null);
    setPendingHandoffSeatId(null);
    setError('');
    setScreen('home');
  }, [closeMesh, selectedGame.settings.host, session, updateLocalSeats]);

  const changeGame = useCallback(() => {
    if (pairingRole !== 'host') return;
    if (
      gameStartedRef.current &&
      gameState?.ctx.gameover === undefined &&
      !window.confirm('Abandon this match and choose another game? Player seats and connections will stay in the room.')
    ) return;

    bridgeRef.current?.stop();
    bridgeRef.current = null;
    gameStartedRef.current = false;
    setGameStarted(false);
    setGameState(null);
    setActiveSeatId(null);
    setPinGateSeatId(null);
    setRevealGateSeatId(null);
    setHandoffSeatId(null);
    setPendingHandoffSeatId(null);
    previousTurnSeat.current = null;

    const saved = session.getHostSnapshot()?.state as SavedHostData | undefined;
    const roomData = { ...saved };
    delete roomData.engineState;
    session.saveHostSnapshot({
      matchId: selectedGameIdRef.current,
      state: {
        ...roomData,
        gameId: selectedGameIdRef.current,
        seatByToken: Object.fromEntries(seatByToken.current),
        localSeatIds: localSeatIdsRef.current,
        gameSettings: hostGameSettingsRef.current,
        playerNames: playerNamesRef.current,
      } satisfies SavedHostData,
    });
    setHasSavedGame(false);
    setCanResumeSavedGame(true);
    setError('');
    setScreen('lobby');
    pushLobbyRoster();
  }, [gameState?.ctx.gameover, pairingRole, pushLobbyRoster, session]);

  const configureJoinMesh = useCallback(async () => {
    const networkProfile = await getNetworkProfile();
    const mesh = new PeerMesh({
      role: 'peer',
      iceServers: iceServersForProfile(networkProfile),
    });
    meshRef.current = mesh;
    mesh.onMessage((_peerId, message) => {
      if (isRecord(message) && message.type === 'lobby-error' && typeof message.message === 'string') {
        setError(message.message);
        return;
      }
      if (!isLobbyRosterMessage(message)) return;
      const selected = findGameRuntime(message.gameId);
      if (!selected) {
        setError(`The host selected an unsupported game: ${message.gameId}.`);
        return;
      }
      allPlayerIDsRef.current = message.playerIDs;
      selectedGameIdRef.current = selected.id;
      setSelectedGameId(selected.id);
      setLocalGameSettings(localSettingsStore.getGameSettings(selected.id, selected.settings.local));
      updateLocalSeats(message.localSeatIDs);
      const leavingGame = gameStartedRef.current && !message.gameStarted;
      gameStartedRef.current = message.gameStarted;
      setGameStarted(message.gameStarted);
      if (leavingGame) {
        bridgeRef.current?.stop();
        bridgeRef.current = null;
        setGameState(null);
        setActiveSeatId(null);
        setPinGateSeatId(null);
        setRevealGateSeatId(null);
        setHandoffSeatId(null);
        setPendingHandoffSeatId(null);
        setScreen('lobby');
      }
      setPlayers(message.playerIDs.map((id) => ({
        id,
        name: message.playerNames?.[id] || defaultLobbyPlayerName(id, message.localSeatIDs, 'join'),
        connected: message.connectedPlayerIDs?.includes(id) ?? true,
        connectionLost: message.connectionLostPlayerIDs?.includes(id) ?? false,
        connectionInfo: message.connectionInfoBySeat?.[id],
      })));
      const receivedNames = isPlayerNames(message.playerNames) ? message.playerNames : {};
      playerNamesRef.current = receivedNames;
      setPlayerNames(receivedNames);
      if (message.gameSettings) {
        try {
          const settings = resolveGameSettings(selected.settings.host, message.gameSettings);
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
    let connectedBefore = false;
    mesh.onPeerStatus(({ connected, error: peerError }) => {
      if (connected) connectedBefore = true;
      if (!connected) {
        if (connectedBefore) {
          setError(connectionToHostLostMessage(peerError));
        } else if (peerError) {
          setError(connectionFailureMessage(peerError));
        }
        return;
      }
      setScreen('lobby');
      const tokens = seatTokensRef.current;
      const hostPeerId = session.getHostPeerId();
      if (!hostPeerId) {
        setError('The host pairing information is missing. Please scan the host QR code again.');
        return;
      }
      mesh.send(hostPeerId, { type: 'lobby-seats', tokens } satisfies LobbySeatRequest);
    });
  }, [localSettingsStore, session, updateLocalSeats]);

  const beginJoin = useCallback(async () => {
    closeMesh();
    seatByPeer.current.clear();
    seatTokensRef.current = [session.getOrCreateSeatToken(0)];
    updateLocalSeats(['pending-0']);
    setPlayers([{ id: '0', name: 'Host', connected: true }, { id: 'pending-0', name: 'You', connected: true }]);
    setPairingRole('join');
    setPairingStep('offer');
    setSignal('');
    setError('');
    gameStartedRef.current = false;
    setGameStarted(false);
    setScreen('pairing');
    await configureJoinMesh();
  }, [closeMesh, configureJoinMesh, session, updateLocalSeats]);

  const retryPairing = useCallback(() => {
    setError('');
    if (pairingRole === 'host') {
      void launchHost(gameStartedRef.current || connectedPeers.current.size > 0);
      return;
    }
    closeMesh();
    void configureJoinMesh();
    setSignal('');
    setPairingStep('offer');
  }, [closeMesh, configureJoinMesh, launchHost, pairingRole]);

  useEffect(() => {
    if (!restoreOnLoad.current.pending) return;
    restoreOnLoad.current.pending = false;
    if (restoreOnLoad.current.role === 'host') {
      beginHost();
    } else {
      beginJoin();
    }
  }, [beginHost, beginJoin]);

  const handleScan = useCallback(async (text: string, roleOverride?: PairingRole): Promise<boolean> => {
    try {
      setError('');
      const payload = decodeSignal(text);
      const activeRole = roleOverride ?? pairingRole;
      const mesh = meshRef.current;
      if (!mesh) throw new Error('Start pairing before scanning a code.');
      if (activeRole === 'host') {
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
        const maxPlayers = getGameRuntime(selectedGameIdRef.current).maxPlayers;
        if (!seat && new Set([...localSeatIdsRef.current, ...seatByToken.current.values()]).size >= maxPlayers) {
          mesh.cancelPeer(payload.peerId);
          throw new Error(`${getGameRuntime(selectedGameIdRef.current).name} supports at most ${maxPlayers} player seats.`);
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
        return true;
      }

      if (payload.kind !== 'offer') {
        throw new Error('This is a player reply code. Paste the host invite code here instead; the host uses this reply code.');
      }
      const answer = await mesh.acceptOffer(payload);
      const token = seatTokensRef.current[0] ?? session.getOrCreateSeatToken(0);
      seatTokensRef.current = [token];
      setSignal(encodeSignalUrl({ ...answer, playerToken: token }));
      setPairingStep('answer');
      session.saveHostPeerId(payload.peerId);
      return true;
    } catch (cause) {
      setError(errorMessage(cause));
      return false;
    }
  }, [pairingRole, refreshHostRoster, saveHostRoster, session]);

  const handleLaunchedSignal = useCallback(async (url: string) => {
    try {
      const payload = decodeSignal(url);
      if (payload.kind === 'offer') {
        await beginJoin();
      }
      await handleScan(url, payload.kind === 'offer' ? 'join' : 'host');
    } catch (cause) {
      setError(errorMessage(cause));
    }
  }, [beginJoin, handleScan]);

  const addPlayerDevice = useCallback(() => {
    if (pairingRole !== 'host' || !meshRef.current) return;
    setError('');
    setScreen('pairing');
    setPairingStep('offer');
    void launchHost(true);
  }, [launchHost, pairingRole]);

  const addLocalSeat = useCallback(() => {
    if (gameStartedRef.current) return;
    if (pairingRole === 'host') {
      if (allPlayerIDsRef.current.length >= selectedGame.maxPlayers) {
        setError(`${selectedGame.name} supports at most ${selectedGame.maxPlayers} player seats.`);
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
    if (allPlayerIDsRef.current.length >= selectedGame.maxPlayers || seatTokensRef.current.length >= selectedGame.maxPlayers) {
      setError(`${selectedGame.name} supports at most ${selectedGame.maxPlayers} player seats.`);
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
  }, [pairingRole, pushLobbyRoster, refreshHostRoster, saveHostRoster, selectedGame.maxPlayers, selectedGame.name, session, updateLocalSeats]);

  const startGame = useCallback(() => {
    try {
      const snapshot = session.getHostSnapshot();
      const saved = snapshot?.state as SavedHostData | undefined;
      const savedGameId = saved?.gameId ?? snapshot?.matchId;
      if (pairingRole === 'host' && saved?.engineState && savedGameId !== selectedGame.id) {
        throw new Error('This saved match belongs to a different game. Discard the room before starting another game.');
      }
      if (pairingRole === 'host' && saved?.engineState && !selectedGame.isCompatibleState(saved.engineState)) {
        throw new Error('This saved game is incompatible with the current version. Discard the room and start a fresh game.');
      }
      const playerOrder = pairingRole === 'host'
        ? saved?.engineState?.ctx.playOrder ?? players.filter((player) => player.connected).map((player) => player.id)
        : allPlayerIDsRef.current.filter((id) => !id.startsWith('pending-'));
      if (playerOrder.length < selectedGame.minPlayers || playerOrder.length > selectedGame.maxPlayers) {
        throw new Error(`${selectedGame.name} needs ${selectedGame.minPlayers}–${selectedGame.maxPlayers} players.`);
      }
      const mesh = meshRef.current;
      if (!mesh) throw new Error('The game transport is unavailable. Reopen the lobby and try again.');
      bridgeRef.current?.stop();
      const firstLocalSeat = localSeatIdsRef.current.find((id) => !id.startsWith('pending-'));
      if (!firstLocalSeat) throw new Error('This device has no assigned player seats yet.');
      previousTurnSeat.current = saved?.engineState?.ctx.currentPlayer ?? firstLocalSeat;
      setHandoffSeatId(null);
      setPendingHandoffSeatId(null);
      const bridge = selectedGame.createBridge({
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
            matchId: selectedGame.id,
            state: {
              ...priorData,
              gameId: selectedGame.id,
              engineState: bridge.getRawState() ?? undefined,
              seatByToken: Object.fromEntries(seatByToken.current),
              localSeatIds: localSeatIdsRef.current,
              gameSettings: hostGameSettingsRef.current,
              playerNames: playerNamesRef.current,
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
        setRevealGateSeatId(null);
      } else if (localSeatIdsRef.current.length > 1) {
        setActiveSeatId(null);
        setPinGateSeatId(null);
        setRevealGateSeatId(firstLocalSeat);
      } else {
        setActiveSeatId(firstLocalSeat);
        setPinGateSeatId(null);
        setRevealGateSeatId(null);
      }
    } catch (cause) {
      setError(errorMessage(cause));
    }
  }, [pairingRole, pinStore, players, pushLobbyRoster, selectedGame, session]);

  useEffect(() => {
    if (screen === 'game' && pairingRole === 'host' && gameStartedRef.current && !bridgeRef.current) {
      startGame();
    }
  }, [pairingRole, screen, startGame]);

  const selectSeat = useCallback((seatId: string) => {
    if (pinStore.hasPin(seatId)) {
      setActiveSeatId(null);
      setPinGateSeatId(seatId);
      setRevealGateSeatId(null);
      setHandoffSeatId(null);
      setPendingHandoffSeatId(null);
      setError('');
      return;
    }
    if (localSeatIdsRef.current.length > 1) {
      setActiveSeatId(null);
      setPinGateSeatId(null);
      setRevealGateSeatId(seatId);
      setHandoffSeatId(null);
      setPendingHandoffSeatId(null);
      setError('');
      return;
    }
    bridgeRef.current?.setPlayerID(seatId);
    setActiveSeatId(seatId);
    setPinGateSeatId(null);
    setRevealGateSeatId(null);
    setHandoffSeatId(null);
    setPendingHandoffSeatId(null);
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
      setRevealGateSeatId(null);
      setHandoffSeatId(null);
      setPendingHandoffSeatId(null);
      setError('');
    } catch (cause) {
      setError(errorMessage(cause));
    }
  }, [pinGateSeatId, pinStore]);

  const revealSeat = useCallback(() => {
    const seatId = revealGateSeatId ?? handoffSeatId;
    if (!seatId) return;
    bridgeRef.current?.setPlayerID(seatId);
    setActiveSeatId(seatId);
    setRevealGateSeatId(null);
    setHandoffSeatId(null);
    setPendingHandoffSeatId(null);
  }, [handoffSeatId, revealGateSeatId]);

  useEffect(() => {
    if (!pendingHandoffSeatId) return;
    const timer = window.setTimeout(() => {
      setPendingHandoffSeatId(null);
      setActiveSeatId(null);
      if (localSeatIdsRef.current.includes(pendingHandoffSeatId)) {
        if (pinStore.hasPin(pendingHandoffSeatId)) setPinGateSeatId(pendingHandoffSeatId);
        else setHandoffSeatId(pendingHandoffSeatId);
      }
    }, 2000);
    return () => window.clearTimeout(timer);
  }, [pendingHandoffSeatId, pinStore]);

  useLayoutEffect(() => {
    const currentSeat = gameState?.ctx.currentPlayer;
    if (screen !== 'game' || localSeatIds.length < 2 || !currentSeat || !gameState) return;
    if (previousTurnSeat.current === currentSeat) return;
    previousTurnSeat.current = currentSeat;
    if (!selectedGame.requiresSeatHandoff(gameState.ctx)) {
      setPendingHandoffSeatId(null);
      return;
    }
    setPinGateSeatId(null);
    setRevealGateSeatId(null);
    setHandoffSeatId(null);
    setPendingHandoffSeatId(currentSeat);
  }, [gameState, localSeatIds, screen, selectedGame]);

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
    const processUrl = (url: string) => {
      if (!/#(?:o|a)=/.test(url)) return;
      const id = url.slice(url.indexOf('#'));
      if (incomingSignalIds.current.has(id)) return;
      incomingSignalIds.current.add(id);
      void handleLaunchedSignal(url);
    };
    const onHashChange = () => processUrl(window.location.href);
    window.addEventListener('hashchange', onHashChange);
    processUrl(window.location.href);

    const launchQueueWindow = window as Window & {
      launchQueue?: {
        setConsumer: (consumer: (params: { targetURL?: string }) => void) => void;
      };
    };
    launchQueueWindow.launchQueue?.setConsumer(({ targetURL }) => {
      if (targetURL) processUrl(targetURL);
    });

    if (typeof BroadcastChannel !== 'undefined') {
      const channel = new BroadcastChannel('party-games-answer-handoff');
      const onMessage = (event: MessageEvent<unknown>) => {
        if (
          !isRecord(event.data) ||
          event.data.type !== 'answer-link' ||
          typeof event.data.id !== 'string' ||
          typeof event.data.url !== 'string'
        ) return;
        if (pairingRole !== 'host' || incomingSignalIds.current.has(event.data.id)) return;
        if (!meshRef.current) return;
        const id = event.data.id;
        incomingSignalIds.current.add(id);
        void handleScan(event.data.url).then((accepted) => {
          if (!accepted) incomingSignalIds.current.delete(id);
          channel.postMessage({ type: 'answer-link-result', id, accepted });
        });
      };
      channel.addEventListener('message', onMessage);
      return () => {
        window.removeEventListener('hashchange', onHashChange);
        channel.removeEventListener('message', onMessage);
        channel.close();
      };
    }

    return () => window.removeEventListener('hashchange', onHashChange);
  }, [handleLaunchedSignal, handleScan, pairingRole]);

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
    if (
      screen !== 'game' ||
      pairingRole !== 'host' ||
      selectedGameId !== defaultGameId ||
      gameState?.ctx.phase !== 'reveal' ||
      gameState.ctx.gameover
    ) return;
    const timer = setTimeout(() => bridgeRef.current?.hostMove('0', 'nextRound'), 2800);
    return () => clearTimeout(timer);
  }, [gameState?.ctx.gameover, gameState?.ctx.phase, pairingRole, screen, selectedGameId]);

  useEffect(() => {
    document.documentElement.dataset.theme = generalSettings.theme;
    document.documentElement.dataset.reduceMotion = String(generalSettings.reduceMotion);
  }, [generalSettings.reduceMotion, generalSettings.theme]);

  useEffect(() => {
    session.saveLastScreen(screen);
    session.saveLastRole(pairingRole);
  }, [pairingRole, screen, session]);

  useEffect(() => {
    if (!gameState) {
      feedbackRevision.current = -1;
      return;
    }
    const previousRevision = feedbackRevision.current;
    feedbackRevision.current = gameState.revision;
    if (
      previousRevision >= 0 &&
      gameState.revision > previousRevision &&
      screen === 'game' &&
      generalSettings.soundHaptics
    ) {
      playLocalFeedback();
    }
  }, [gameState?.revision, generalSettings.soundHaptics, screen]);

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
    setHandoffSeatId(null);
    setPendingHandoffSeatId(null);
    setScreen('home');
  };
  let roomContent: ComponentChildren;
  if (screen === 'pairing') {
    roomContent = (
      <PairingModal
        role={pairingRole}
        signal={signal}
        step={pairingStep}
        error={error}
        onScan={pairScan}
        onRetry={retryPairing}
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
        availableGames={gameCatalog.map(({ id, name }) => ({ id, name }))}
        selectedGameId={selectedGameId}
        gameName={selectedGame.name}
        minPlayers={selectedGame.minPlayers}
        maxPlayers={selectedGame.maxPlayers}
        hostSettingDefinitions={selectedGame.settings.host ?? []}
        hostGameSettings={hostGameSettings}
        localSettingDefinitions={selectedGame.settings.local ?? []}
        localGameSettings={localGameSettings}
        generalSettings={generalSettings}
        onHostSettingChange={updateHostGameSetting}
        onGameChange={updateSelectedGame}
        onLocalSettingChange={updateLocalGameSetting}
        onGeneralSettingChange={updateGeneralSetting}
        onAddPlayer={addPlayerDevice}
        onAddLocalSeat={addLocalSeat}
        onSetPin={setSeatPin}
        onRemovePin={removeSeatPin}
        onPlayerNameChange={updatePlayerName}
        onStart={startGame}
        onChangeGame={changeGame}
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
          seatNames={playerNames}
          activeSeatId={activeSeatId}
          protectedSeatIds={protectedSeatIds}
          onSelect={selectSeat}
        />
        {pinGateSeatId ? (
          <PinGate
            seatName={playerDisplayName(playerNames, pinGateSeatId)}
            error={error}
            onUnlock={(pin) => { void unlockSeat(pin); }}
            onBack={() => {
              setPinGateSeatId(null);
              setRevealGateSeatId(null);
              setHandoffSeatId(null);
              setPendingHandoffSeatId(null);
              setActiveSeatId(null);
              setScreen('lobby');
            }}
          />
        ) : handoffSeatId ? (
          <SeatHandoff seatName={playerDisplayName(playerNames, handoffSeatId)} onReveal={revealSeat} />
        ) : revealGateSeatId ? (
          <SeatRevealGate
            seatName={playerDisplayName(playerNames, revealGateSeatId)}
            onReveal={revealSeat}
          />
        ) : gameState && activeSeatId ? (
          <>
            {pendingHandoffSeatId && (
              <TurnFeedback seatName={playerDisplayName(playerNames, pendingHandoffSeatId)} />
            )}
            {selectedGame.renderView({
              G: gameState.G,
              ctx: gameState.ctx,
              playerID: activeSeatId,
              playerNames,
              topology: generalSettings.topology,
              localSettings: localGameSettings,
              move: (name, ...args) => bridgeRef.current?.move(name, ...args),
            })}
          </>
        ) : pendingHandoffSeatId ? (
          <TurnFeedback seatName={playerDisplayName(playerNames, pendingHandoffSeatId)} />
        ) : gameState ? (
          <div class="waiting-player-card" role="status">
            <span class="waiting-player-icon" aria-hidden="true">🃏</span>
            <p class="eyebrow">YOUR TURN IS COMING</p>
            <strong>Waiting for {playerDisplayName(playerNames, gameState.ctx.currentPlayer)}</strong>
            <span class="waiting-player-dots" aria-hidden="true"><i /><i /><i /></span>
          </div>
        ) : (
          <p class="muted">Getting the game ready…</p>
        )}
        <button class="text-button game-lobby-link" onClick={() => {
          setActiveSeatId(null);
          setPinGateSeatId(null);
          setRevealGateSeatId(null);
          setHandoffSeatId(null);
          setPendingHandoffSeatId(null);
          setScreen('lobby');
        }}>Back to lobby</button>
        {pairingRole === 'host' && (
          <button class="text-button game-lobby-link" onClick={changeGame}>
            Change game / abandon match
          </button>
        )}
      </section>
    );
  }

  const roomStage = screen === 'pairing' ? 0 : screen === 'lobby' ? 1 : 2;
  return (
    <main class="room-shell">
      <header class="room-header">
        <div class="room-brand">
          <span aria-hidden="true">🎉</span>
          <div><strong>Party Games</strong><small>{selectedGame.name} · {pairingRole === 'host' ? 'Host room' : 'Joining'}</small></div>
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
    value.tokens.length <= MAX_PLAYER_SEATS &&
    value.tokens.every((token) => typeof token === 'string' && token.length > 0);
}

function isLobbyRosterMessage(value: unknown): value is LobbyRosterMessage {
  return isRecord(value) &&
    value.type === 'lobby-roster' &&
    typeof value.gameId === 'string' &&
    typeof value.gameStarted === 'boolean' &&
    Array.isArray(value.playerIDs) &&
    value.playerIDs.every((id) => typeof id === 'string') &&
    (value.connectedPlayerIDs === undefined ||
      (Array.isArray(value.connectedPlayerIDs) &&
        value.connectedPlayerIDs.every((id) => typeof id === 'string'))) &&
      (value.connectionLostPlayerIDs === undefined ||
        (Array.isArray(value.connectionLostPlayerIDs) &&
          value.connectionLostPlayerIDs.every((id) => typeof id === 'string'))) &&
    (value.connectionInfoBySeat === undefined ||
      (isRecord(value.connectionInfoBySeat) &&
        Object.values(value.connectionInfoBySeat).every(isConnectionInfo))) &&
    Array.isArray(value.localSeatIDs) &&
    value.localSeatIDs.every((id) => typeof id === 'string') &&
    (value.gameSettings === undefined || isGameSettings(value.gameSettings)) &&
    (value.playerNames === undefined || isPlayerNames(value.playerNames));
}

function isLobbyNameMessage(value: unknown): value is LobbyNameMessage {
  return isRecord(value) &&
    value.type === 'lobby-name' &&
    typeof value.seatId === 'string' &&
    /^\d+$/.test(value.seatId) &&
    typeof value.name === 'string' &&
    value.name.length <= 24;
}

function isPlayerNames(value: unknown): value is Record<string, string> {
  if (!isRecord(value)) return false;
  const entries = Object.entries(value);
  return entries.length <= MAX_PLAYER_SEATS &&
    entries.every(([seatId, name]) =>
      /^\d+$/.test(seatId) && typeof name === 'string' && name.length <= 24,
    );
}

function defaultLobbyPlayerName(
  seatId: string,
  localSeatIDs: readonly string[],
  role: PairingRole,
): string {
  if (localSeatIDs.includes(seatId)) {
    if (role === 'host') {
      return localSeatIDs[0] === seatId ? 'Host (you)' : `Local player ${Number(seatId) + 1}`;
    }
    return localSeatIDs[0] === seatId ? 'You' : `Local player ${Number(seatId) + 1}`;
  }
  if (role === 'join' && seatId === '0') return 'Host';
  return `Player ${Number(seatId) + 1}`;
}

function isGameSettings(value: unknown): value is Record<string, GameSettingValue> {
  return isRecord(value) &&
    Object.values(value).every((setting) =>
      typeof setting === 'string' ||
      typeof setting === 'boolean' ||
      (typeof setting === 'number' && Number.isFinite(setting)),
    );
}

function getRosterPlayerIDs(
  gameStarted: boolean,
  state: EngineState<unknown> | null,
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

function connectionFailureMessage(reason: string): string {
  return `Could not connect: ${reason}. Keep both screens open and retry. On the same Wi-Fi, check for guest-network or AP/client isolation and disable VPNs; otherwise try a personal hotspot. STUN cannot bypass blocked UDP, and this app does not currently have a TURN relay.`;
}

function connectionLostMessage(reason: string | undefined, hadConnected: boolean): string {
  if (!hadConnected) return connectionFailureMessage(reason ?? 'The connection ended before setup completed.');
  return `A player lost connection${reason ? ` (${reason})` : ''}. Their seat is saved. Ask them to rejoin from the same device using the host’s current invite code.`;
}

function connectionToHostLostMessage(reason: string | undefined): string {
  return `Connection to the host was lost${reason ? ` (${reason})` : ''}. Your seat token is saved. Rejoin using the host’s current invite code.`;
}
