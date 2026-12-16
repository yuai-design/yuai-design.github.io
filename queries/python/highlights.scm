(comment) @comment
(string) @string
(integer) @number
(float) @number
(true) @boolean
(false) @boolean
(none) @constant
(function_definition name: (identifier) @function)
(class_definition name: (identifier) @type)
(call function: (identifier) @function)
(call function: (attribute attribute: (identifier) @function))
[
  "import" "from" "as" "def" "class" "return" "if" "elif" "else" "for" "in"
  "while" "try" "except" "finally" "raise" "with" "async" "await" "pass"
  "and" "or" "not" "lambda"
] @keyword
