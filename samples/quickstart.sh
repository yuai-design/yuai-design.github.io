# Preview Counter with hot reload. Press Ctrl+C to stop.
yuai dev ./app.yuai

# Build static HTML for the web
yuai build-static ./app.yuai -o dist

# Check portability and preview suggested fixes
yuai check ./app.yuai --targets web,ios,tui
yuai fix ./app.yuai --targets web,ios,tui
