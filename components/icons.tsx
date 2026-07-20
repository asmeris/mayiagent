import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement>;

function Icon({ children, ...props }: IconProps) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>{children}</svg>;
}

export function ArrowIcon(props: IconProps) { return <Icon {...props}><path d="M5 12h14M13 6l6 6-6 6" /></Icon>; }
export function DownloadIcon(props: IconProps) { return <Icon {...props}><path d="M12 3v12m0 0 4-4m-4 4-4-4M5 20h14" /></Icon>; }
export function PlayIcon(props: IconProps) { return <Icon {...props}><path d="m8 5 11 7-11 7Z" /></Icon>; }
export function PauseIcon(props: IconProps) { return <Icon {...props}><path d="M8 5v14M16 5v14" /></Icon>; }
export function SparkIcon(props: IconProps) { return <Icon {...props}><path d="m12 3 1.3 4.4a5 5 0 0 0 3.3 3.3L21 12l-4.4 1.3a5 5 0 0 0-3.3 3.3L12 21l-1.3-4.4a5 5 0 0 0-3.3-3.3L3 12l4.4-1.3a5 5 0 0 0 3.3-3.3Z" /></Icon>; }
export function UploadIcon(props: IconProps) { return <Icon {...props}><path d="M12 16V4m0 0L8 8m4-4 4 4" /><path d="M5 14v5h14v-5" /></Icon>; }
export function ShieldIcon(props: IconProps) { return <Icon {...props}><path d="M12 3 5 6v5c0 4.6 2.9 8.1 7 10 4.1-1.9 7-5.4 7-10V6Z" /><path d="m9 12 2 2 4-4" /></Icon>; }
export function WarningIcon(props: IconProps) { return <Icon {...props}><path d="m12 3 10 18H2Z" /><path d="M12 9v5m0 3h.01" /></Icon>; }
export function GlobeIcon(props: IconProps) { return <Icon {...props}><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18" /></Icon>; }
export function HelpIcon(props: IconProps) { return <Icon {...props}><circle cx="12" cy="12" r="9" /><path d="M9.8 9a2.4 2.4 0 1 1 3.5 2.15c-.9.48-1.3.95-1.3 1.85" /><path d="M12 17h.01" /></Icon>; }
