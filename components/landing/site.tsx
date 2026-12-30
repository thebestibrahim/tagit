import type { ReactNode } from "react";
import { Closing } from "./closing";
import { LandingFooter } from "./footer";
import { tenor } from "./font";
import { LandingNav } from "./nav";
import type { Room } from "./rooms";
import s from "./landing.module.css";
import "./rooms.css";

/** What every public page shares: its room, the menu, the invitation to makers and the foot of the page. */
export function Site({ room, here, closing = true, children }: { room: Room; here?: string; closing?: boolean; children: ReactNode }) {
  return (
    <div className={`${s.page} ${tenor.className}`} data-room={room}>
      <LandingNav here={here} />
      <main>{children}</main>
      <div className={s.foot}>
        {closing && <Closing />}
        <LandingFooter />
      </div>
    </div>
  );
}
