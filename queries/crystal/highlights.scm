(comment) @comment
(string) @string
(simple_symbol) @constant
(integer) @number
(float) @number
(true) @boolean
(false) @boolean
(nil) @constant
(constant) @type
(method name: (identifier) @function)
(call method: (identifier) @function)
(self) @keyword
[
  "module" "class" "def" "end" "do" "if" "elsif" "else" "unless"
  "case" "when" "while" "for" "in" "return" "yield" "begin" "rescue" "ensure"
  "and" "or" "not"
] @keyword
