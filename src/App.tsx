import { GarmentContactSheet } from "@/components/GarmentContactSheet";

export function App() {
  const isGarmentPreview =
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).get("preview") === "garments";

  if (isGarmentPreview) {
    return <GarmentContactSheet />;
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-3xl flex-col justify-center px-6 py-12">
      <div className="border-t border-hairline pt-6">
        <p className="text-xs font-medium tracking-[0.16em] text-ink-muted uppercase">
          Lesswear
        </p>
        <h1 className="mt-2 text-2xl font-medium tracking-tight text-ink">
          Capsule wardrobe roadmap
        </h1>
        <p className="mt-2 max-w-md text-sm leading-relaxed text-ink-muted">
          Foundation scaffold verified. Domain data, garment line art, and views
          arrive in Waves 2 and 3.
        </p>
      </div>
    </main>
  );
}
