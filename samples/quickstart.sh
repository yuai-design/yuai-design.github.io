# Start a live hot-reloading dev server
yuai dev app.yuai

# Build an SEO-friendly static site with instant client hydration
yuai build-static app.yuai -o dist

# Add iOS & terminal support and auto-scope any web-only styles
yuai fix app.yuai --targets web,ios,tui --write
