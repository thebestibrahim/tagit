import { ENV } from "@/lib/environment";

/**
 * Whether owners can hide their name. The setting is only on staging so far, so
 * only staging may promise it. Delete this once it is live everywhere.
 */
export const PRIVATE_NAMES = ENV.isStaging;
