<template>
  <div class="band-banner">
    <img
      class="band-photo"
      src="/mygo.webp"
      width="2172"
      height="724"
      alt="MyGO!!!!!"
      aria-description="就算迷路，也要一起前进。"
      fetchpriority="high"
    />
    <div class="band-caption" aria-hidden="true">
      <svg viewBox="0 0 332 100" class="wordmark">
        <defs>
          <linearGradient id="blue-ink" x1="0" x2="0.45" y1="0" y2="1">
            <stop stop-color="#1765a2" />
            <stop offset="1" stop-color="#18a4dd" />
          </linearGradient>
        </defs>
        <g fill="url(#blue-ink)" transform="translate(12 9) skewX(-12) rotate(-3 140 43)">
          <path d="M0 66 5 8 19 7 33 44 48 6 62 4 64 62 51 64 50 28 36 64 26 65 15 29 13 64Z" />
          <path d="M65 21 79 20 89 48 101 19 115 18 92 69Q86 84 66 82L68 71Q79 72 82 63Z" />
          <path
            d="M171 15 161 24C150 12 128 17 127 37 125 54 140 61 155 52L156 43 141 44 142 33 170 31 168 59C137 80 109 63 112 36 115 5 150 -5 171 15Z"
          />
          <path
            fill-rule="evenodd"
            d="M208 3C252 2 246 66 204 66 160 66 166 5 208 3ZM207 16C184 16 180 54 204 53 227 52 230 16 207 16Z"
          />
          <path id="bang" d="M245 9 258 7 253 47 244 48ZM243 53 254 52 253 63 242 64Z" />
          <use href="#bang" x="16.5" y="-1" />
          <use href="#bang" x="33" y="1" />
          <use href="#bang" x="49.5" y="-2" />
          <use href="#bang" x="66" y="-1" />
          <path d="M3 78Q162 57 316 70L259 71 275 73Q159 69 9 83L25 79Z" />
          <path
            fill="#fff"
            opacity=".9"
            d="M10 50 152 32 53 47ZM156 53 311 32 203 50ZM220 15 310 5 256 14ZM7 22 80 11 33 20Z"
          />
        </g>
      </svg>
      <p>就算迷路，也要一起前进。</p>
    </div>
  </div>
</template>
