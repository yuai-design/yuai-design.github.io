use std::sync::{Arc, Mutex};
use yuai_source_rust::{Route, SourceBinding, Target, Value, YuaiHost};

fn tasks(bytes: &[u8], target: Target) -> Result<YuaiHost, String> {
    let task = Arc::new(Mutex::new(serde_json::json!({
        "id": "7", "title": "Pack the maps", "done": false
    })));
    let reader = task.clone();
    let binding = SourceBinding::new()
        .query("current", move |_| {
            Ok(Value::from_json(&reader.lock().unwrap()))
        })
        .command("toggle", move |args| {
            if args.get("id") != Some(&Value::String("7".into())) {
                return Err("Unknown task".into());
            }
            let mut row = task.lock().unwrap();
            row["done"] = (!row["done"].as_bool().unwrap()).into();
            Ok(Value::from_json(&row))
        });
    YuaiHost::from_bundle_bytes(bytes, Route::default(), target,
        [("Tasks".into(), binding)].into())
}
