'use client';

export default function ShopError({ reset }: { reset: () => void }) {
  return (
    <div className="narrow">
      <h1>
        Something <em>went wrong</em>
      </h1>
      <p className="about">Please try again in a moment.</p>
      <button className="btn" onClick={reset}>
        Try again
      </button>
    </div>
  );
}
