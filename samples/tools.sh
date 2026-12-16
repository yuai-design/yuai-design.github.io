yuai check samples/Status/Status.yuai --targets web,ios,macos,tui
yuai check samples/Chart/Chart.yuai --targets web,garnet
yuai to-json ../yuai-target-garnet/garnet.port.yuai --port-only
yuai fix samples/Status/Status.yuai --targets web,tui
yuai test samples/SharedTask/SharedTask.yuai
yuai tokenize samples/Status/Status.yuai --lang yuai
yuai lsp --targets web,tui
