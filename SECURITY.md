# Security

Blood SVG optimises trusted, standalone SVGs; it is not a sanitizer. Do not inject untrusted output into HTML or expose the native loopback optimiser to the Internet. The optional static browser build performs bounded local processing and renders previews only as image resources, never inline SVG. It is not a sanitizer. Isolate unfamiliar SVG processing with OS-level resource limits.

Report suspected vulnerabilities using GitHub private vulnerability reporting if enabled. Otherwise request a private contact channel before sharing details. Use a minimal synthetic reproducer; never include confidential artwork, credentials or personal information.
