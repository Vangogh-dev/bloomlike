import { signOutAction } from "@/app/(desk)/actions";

/** Signs out with a full page load, which drops every screen Next was keeping for this person. */
export async function leaveDesk(): Promise<void> {
  await signOutAction();
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- the reload is the point
  window.location.assign("/signin");
}
