export { AccountErasureService, type EraseAccountInput } from './account-erasure.service.js';
export type { GrantedConnectionRevoker } from './account-erasure.service.js';
export {
  IdentityService,
  type IdentityServiceOptions,
  type AuthenticatedSession,
  type IssuedSession,
  type LoginAlertNotifier,
  type NewSignIn,
  type PendingMfa,
  type SignupGate,
} from './identity.service.js';
export {
  LoginGate,
  revokeTrustedDevices,
  type HumanCheck,
  type IssuedDevice,
  type LoginGateOptions,
} from './login-gate.js';
export { toUserDto } from './mappers.js';
export type { Clock } from './clock.js';
export {
  PolicyService,
  type PolicyServiceOptions,
  type PolicyAcceptanceVersions,
} from './policy.service.js';
export {
  AccountEmailService,
  type AccountEmailOptions,
  type AccountNotifier,
  type VerificationSendResult,
} from './account-email.service.js';
export {
  MfaService,
  type MfaServiceOptions,
  type SecondFactor,
  type SecondFactorMethod,
  type TotpEnrollment,
} from './mfa.service.js';
export {
  SocialSignInService,
  SocialSignInError,
  type SocialResult,
  type SocialSignInOptions,
} from './social.service.js';
export {
  OidcError,
  RobloxSignIn,
  type ExternalProfile,
  type IdentityProviderPort,
  type OidcClientOptions,
} from './oidc.js';
export { PasskeyService, type PasskeyOptions } from './passkey.service.js';
export {
  AccountChangeService,
  type AccountChangeNotifier,
  type AccountChangeOptions,
} from './account-change.service.js';
