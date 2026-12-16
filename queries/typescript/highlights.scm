(comment) @comment
(string) @string
(template_string) @string
(number) @number
(true) @boolean
(false) @boolean
(null) @constant
(type_identifier) @type
(predefined_type) @type
(property_identifier) @property
(function_declaration name: (identifier) @function)
(method_definition name: (property_identifier) @function)
(call_expression function: (identifier) @function)
(call_expression function: (member_expression property: (property_identifier) @function))
[
  "import" "export" "from" "const" "let" "var" "function" "return" "async"
  "await" "if" "else" "for" "of" "in" "while" "new" "type" "interface"
  "class" "extends" "implements" "as" "try" "catch" "throw" "typeof"
] @keyword
