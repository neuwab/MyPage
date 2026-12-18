# Vendor libraries

Third-party static libraries used by demos. Prefer vendoring over external CDNs so the site works offline and on GitHub Pages without network dependencies.

## KaTeX 0.16.9

- Files: `katex.min.js`, `katex/katex.min.css`, `katex/fonts/*.woff2` (20 font files)
- Usage: `<link rel="stylesheet" href=".../katex/katex.min.css">` + `katex.renderToString(..., {displayMode:true})` for full HTML + CSS formula rendering
- License: MIT
- Source: https://katex.org/ (downloaded from cdnjs `KaTeX/0.16.9/katex.min.js`)
- Used by: `demos/negative-sampling-nce-universe/index.html`, `demos/llm-quantization/index.html`
- Mode: default HTML+MathML output with KaTeX CSS and fonts; works fully offline
