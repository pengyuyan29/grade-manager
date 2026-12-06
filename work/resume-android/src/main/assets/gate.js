function padEditorDocument(html) {
  // The editor uses the same breakpoint in its styles and its editing-mode controller.
  return html
    .replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi, (_, open, css, close) =>
      open + css.replace(/max-width:\s*700px\)/g, 'max-width: 920px)')
                .replace(/min-width:\s*701px\)/g, 'min-width: 921px)') + close)
    .replace(/matchMedia\("\(max-width:\s*700px\)"\)/g, 'matchMedia("(max-width:920px)")')
    .replace('</head>', '<link rel="stylesheet" href="/pad.css"><script defer src="/pad.js"></script></head>');
}

