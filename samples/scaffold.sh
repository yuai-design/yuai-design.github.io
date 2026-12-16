yuai new notes --source ts --target web
cd notes
yuai test app/main.yuai
yuai compile app/main.yuai
yuai dev app/main.yuai --port 3000
