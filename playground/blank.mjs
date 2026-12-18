export const BLANK_DEMO = {
  id: "blank",
  file: "Counter.yuai",
  label: "Blank Starter",
  source: `use generic.{Column, Row, Heading, Button, Input}

component Main {
  signal count = 0
  signal label = "Aloha"

  style card {
    padding: 16px;
    gap: 12px;
  }

  render {
    <Column::card>
      <Heading>"#{label} (#{count})"</Heading>
      <Input bind={label} placeholder="Greeting..." />
      <Row>
        <Button onClick={count = count + 1}>"Increment"</Button>
        <Button onClick={count = 0}>"Reset"</Button>
      </Row>
    </Column>
  }
}`,
};
