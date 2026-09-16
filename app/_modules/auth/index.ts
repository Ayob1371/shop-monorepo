// Public door of the auth module — the ONLY import path other modules may use.
export { AuthPanel, type AuthPanelProps } from './components/AuthPanel';
export { fetchSessionUser, type LoginResult, type SessionUser } from './data/authApi';
export {
  login,
  logout,
  useSession,
  type SessionState,
  type SessionStatus,
} from './hooks/useSession';
