require "yuai"
require "yuai_target_garnet"

vm = Yuai::VM.new(File.read("SharedTask.ybc").to_slice,
  target: Yuai::Target::Garnet.default_target)
done = false
current = ->{ {id: "7", title: "Pack the maps", done: done} }
resolve = ->(batch : String) {
  queue = [batch]
  until queue.empty?
    step = JSON.parse(queue.shift)
    step["commands"].as_a.each do |cmd|
      next unless cmd["source"] == "Tasks" && cmd["command"] == "toggle"
      ok = cmd["args"]["id"] == "7"
      done = !done if ok
      queue << vm.dispatch_command_result(cmd["command_id"].as_i,
        ok, ok ? current.call : "Unknown task")
    end
    step["demands"].as_a.each do |d|
      next if d["op"] == "unsubscribe"
      next unless d["source"] == "Tasks" && d["query"] == "current"
      queue << vm.dispatch_data_result(d["demand_id"].as_s, true, current.call)
    end
  end
}
resolve.call(vm.initial_batch.not_nil!)
driver = Yuai::Target::Garnet::Driver.new(vm)
