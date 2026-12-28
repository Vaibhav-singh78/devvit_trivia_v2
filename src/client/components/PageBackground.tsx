import type { ReactNode } from 'react';
import pastBg from '../assets/Past_bg.png';

type PageBackgroundProps = {
  opacity?: number;
  children: ReactNode;
};

export const PageBackground = ({ opacity = 0.3, children }: PageBackgroundProps) => (
  <div className="relative isolate flex min-h-screen flex-col bg-gray-950 text-gray-100">
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 select-none overflow-hidden bg-gray-950"
    >
      <img
        src={pastBg}
        alt=""
        draggable={false}
        className="h-full w-full object-cover object-center"
        style={{ opacity }}
      />
      <div className="absolute inset-0 bg-gradient-to-b from-gray-950/70 via-gray-950/45 to-gray-950/75" />
    </div>
    <div className="relative z-10 flex flex-1 flex-col">{children}</div>
  </div>
);
