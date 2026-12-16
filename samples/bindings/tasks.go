package tasks

import (
    "errors"
    yuai "github.com/yuai-design/yuai-source-go"
)

func Open(bytes []byte) (*yuai.Host, error) {
    done := false
    current := func(_ map[string]any) (any, error) {
        return map[string]any{"id": "7", "done": done,
            "title": "Pack the maps"}, nil
    }
    source := yuai.NewSource().Query("current", current)
    source.Command("toggle", func(args map[string]any) (any, error) {
        if args["id"] != "7" { return nil, errors.New("unknown task") }
        done = !done
        return current(nil)
    })
    return yuai.NewHost(bytes, yuai.Route{Path: "/tasks"},
        yuai.DefaultWebTarget(), map[string]*yuai.SourceBinding{"Tasks": source})
}
