import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-canvas p-6 text-center text-text-primary">
      <p className="font-ndot text-badge-mono tracking-[0.22em] text-text-secondary">
        ERROR // 404
      </p>
      <h1 className="mt-2 font-headline-lg text-headline-lg text-text-primary">
        Page not found
      </h1>
      <p className="mt-2 font-body-sm text-body-sm text-text-secondary">
        The requested resource could not be found.
      </p>
      <Link
        href="/"
        className="essential-focus mt-6 inline-flex h-10 items-center rounded-full bg-surface-card px-5 font-label-btn text-label-btn text-text-primary transition-colors hover:bg-surface-subtle"
      >
        Return to Library
      </Link>
    </div>
  );
}
