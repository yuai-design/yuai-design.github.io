yuai compile ./AdaptiveCard.yuai -o build
yuai render build/AdaptiveCard.ybc
yuai render build/AdaptiveCard.ybc --form mobile --width 390
yuai render build/AdaptiveCard.ybc --driver tui --no-color
