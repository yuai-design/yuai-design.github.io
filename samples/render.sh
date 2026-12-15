yuai check ./SharedTask.yuai \
  --targets web,ios,tui
yuai compile ./SharedTask.yuai -o build
yuai render build/SharedTask.ybc \
  -d data.json --driver tui --no-color
yuai inspect build/SharedTask.ybc
