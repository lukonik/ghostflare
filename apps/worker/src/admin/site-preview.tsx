import { useState } from "react";

export function SitePreview() {
  // One homepage per visit. Never take a frame URL from the Admin hash.
  const [version] = useState(Date.now);
  return (
    <main className="relative min-w-0 flex-1">
      <iframe
        title="Site preview"
        data-view-site-preview=""
        className="absolute inset-0 size-full border-0"
        src={`/?v=${version}&admin=1&admin_toolbar=0`}
      />
    </main>
  );
}
