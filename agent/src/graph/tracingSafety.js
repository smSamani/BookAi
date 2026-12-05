import { FoundationGraphError } from "./errors.js";
import { getEnabledAmbientLangSmithTracingVariables } from "../../../shared/contracts/langsmithTrace.js";

const GUARDED_GRAPH_METHODS = new Set(["invoke", "stream", "batch", "streamEvents"]);
const SAFE_GRAPH_PROXY = Symbol("ifixnow.safeGraphProxy");
const safeGraphs = new WeakSet();

export function assertAmbientTracingSafe({ env = process.env } = {}) {
  const enabledVariables = getEnabledAmbientLangSmithTracingVariables(env);
  if (enabledVariables.length > 0) {
    throw new FoundationGraphError(
      "AGENT_GRAPH_AMBIENT_TRACING_UNSAFE",
      "Ambient LangChain tracing must be disabled before an iFixNow graph can run.",
    );
  }
}

export function invokeGraphSafely(graph, input, config) {
  assertAmbientTracingSafe();
  return graph.invoke(input, config);
}

export function createSafeGraphExport(graph) {
  if (!graph || typeof graph.invoke !== "function") {
    throw new FoundationGraphError("AGENT_GRAPH_EXPORT_INVALID", "A compiled graph is required.");
  }
  if (safeGraphs.has(graph) || graph[SAFE_GRAPH_PROXY] === true) return graph;
  const guarded = new Proxy(graph, {
    get(target, property, receiver) {
      if (property === SAFE_GRAPH_PROXY) return true;
      if (GUARDED_GRAPH_METHODS.has(property)) {
        return (...args) => {
          assertAmbientTracingSafe();
          return Reflect.apply(Reflect.get(target, property, target), target, args);
        };
      }
      if (property === "withConfig") {
        return (...args) => createSafeGraphExport(Reflect.apply(Reflect.get(target, property, target), target, args));
      }
      return Reflect.get(target, property, receiver);
    },
  });
  safeGraphs.add(guarded);
  return guarded;
}
