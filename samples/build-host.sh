yuai render ./SharedTask.yuai -d data.json \
  --route /tasks --form mobile --width 390 \
  --scheme dark --snapshot
yuai build-static ./SharedTask.yuai -d data.json \
  -o dist --title "Tasks" --description "Packing list" \
  --hydrate-script ./hydrate.mjs
