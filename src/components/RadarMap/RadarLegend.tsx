import { useState } from 'react';
import type { RadarProductDef } from '../../lib/radarProducts';

interface RadarLegendProps {
  product: RadarProductDef;
  url: string;
  noiseFloorDbz: number;
}

export function RadarLegend({ product, url, noiseFloorDbz }: RadarLegendProps) {
  const [failed, setFailed] = useState(false);
  return (
    <figure className="max-w-full w-fit border border-terminal-border bg-terminal px-2 py-1 text-xs">
      <figcaption className="mb-1 text-phosphor">
        {product.label} ({product.unit})
        {product.unit === 'dBZ' && noiseFloorDbz > 0 && (
          <span className="ml-2 text-phosphor-dim">Filter ≥ {noiseFloorDbz} dBZ</span>
        )}
      </figcaption>
      {failed ? (
        <button className="text-amber hover:underline" onClick={() => setFailed(false)}>
          Legend unavailable · Retry
        </button>
      ) : (
        <img src={url} alt={`NOAA color scale for ${product.label}`} width={500} height={30}
          className="block max-w-full h-auto" onError={() => setFailed(true)} />
      )}
    </figure>
  );
}
