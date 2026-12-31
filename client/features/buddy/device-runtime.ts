import type { DeviceRuntime } from "./types";

// Metro selects the native adapter on Android and iOS.
export const deviceRuntime: DeviceRuntime | undefined = undefined;
