yuai check ./Status.yuai --targets web,ios,macos,tui
yuai fix ./Status.yuai --targets web,tui
yuai tokenize ./Status.yuai --lang yuai
yuai lsp --targets web,tui
