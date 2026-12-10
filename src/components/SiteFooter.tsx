import { cn } from "@/lib/utils";

export const SUPPORT_URL = "https://ko-fi.com/andycarlberg";

const FOOTER_LINK_CLASS =
  "inline-flex min-h-11 items-center underline-offset-4 transition-colors hover:text-ink hover:underline";

export interface SiteFooterProps {
  className?: string | undefined;
}

/** Shared site footer rendered across onboarding and main application views. */
export function SiteFooter({ className }: SiteFooterProps) {
  return (
    <footer
      className={cn(
        "border-t border-hairline pt-4 text-xs text-ink-muted",
        className,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <nav
          aria-label="Site"
          className="flex flex-wrap items-center gap-x-4 gap-y-1"
        >
          <a href="./about" className={FOOTER_LINK_CLASS}>
            About
          </a>
          <a href="./privacy" className={FOOTER_LINK_CLASS}>
            Privacy
          </a>
          <a
            href="https://github.com/andycarlberg/lesswear"
            target="_blank"
            rel="noopener noreferrer"
            className={FOOTER_LINK_CLASS}
          >
            GitHub
          </a>
          <a
            href={SUPPORT_URL}
            target="_blank"
            rel="noopener noreferrer"
            className={FOOTER_LINK_CLASS}
          >
            Tip jar
          </a>
        </nav>
        <p className="inline-flex min-h-11 items-center text-xs text-ink-muted">
          © 2026 the lesswear.app team · GPL-3.0-or-later
        </p>
      </div>
    </footer>
  );
}
