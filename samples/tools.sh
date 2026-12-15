yuai check ./Status.yuai --targets web,ios,macos,tui
yuai check ./Chart.yuai --port-manifest ./garnet.port.yuai --targets web,garnet
yuai to-json ./garnet.port.yuai -o ./garnet.port.json
yuai fix ./Status.yuai --targets web,tui
yuai test ./SharedTask.yuai
yuai tokenize ./Status.yuai --lang yuai
yuai lsp --targets web,tui
