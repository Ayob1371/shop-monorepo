// Public door of the auth module — the ONLY import path other modules may use.
export { AuthPanel, type AuthPanelProps } from './components/AuthPanel';
export { ChangePasswordCard } from './components/ChangePasswordCard';
export { LogoutButton } from './components/LogoutButton';
export { StaffGate } from './components/StaffGate';
export { fetchSessionUser, type LoginResult, type SessionUser } from './data/authApi';
export { roleLanding, isStaffRole, STAFF_ROLES } from './data/roleLanding';
export {
  login,
  logout,
  register,
  useSession,
  type SessionState,
  type SessionStatus,
} from './hooks/useSession';
