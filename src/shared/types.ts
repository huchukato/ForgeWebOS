export type ConnState = "disconnected" | "connecting" | "pairing" | "connected" | "error";

export interface TvInfo {
  modelName?: string;
  version?: string; // webOS version
  serialNumber?: string;
  region?: string;
  hostname?: string;
}

export interface LaunchPoint {
  id: string;
  title: string;
  icon?: string;
  largeIcon?: string;
  appDescription?: string;
  defaultCpType?: string;
}

export interface ExternalInput {
  id: string;
  label: string;
  port: number;
  connected: boolean;
}

export interface VolumeState {
  volume: number;
  muted: boolean;
  volumeMax?: number;
}

export interface DiscoveredTv {
  host: string;
  friendlyName?: string;
  modelName?: string;
}

export interface SshState {
  available: boolean; // port 22 reachable
  connected: boolean;
}

export interface TvStatus {
  state: ConnState;
  error?: string;
  pairing?: boolean;
  info?: TvInfo;
  foregroundApp?: string;
  volume?: VolumeState;
  ssh?: SshState;
}

export interface Settings {
  host: string;
  clientKey: string; // SSAP pairing key
  sshUser: string;
  sshPass: string;
  appliedOps: string[]; // privacy op ids to re-apply after TV reboot
}
