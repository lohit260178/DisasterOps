import { useEffect, useState } from 'react';
import {
  Compass,
  Cpu,
  FileCheck2,
  Loader2,
  Play,
  Route,
  Satellite,
  ScanEye,
  ShieldAlert,
} from 'lucide-react';
import type {
  AgentMessage,
  AgentNodeId,
  DisasterScenario,
  RescueAllocation,
} from '../shared/types';

interface AgentNetworkViewProps {
  scenario: DisasterScenario;
  onAllocationsUpdated?: (allocations: RescueAllocation[]) => void;
}

interface AgentMeta {
  id: AgentNodeId;
  name: string;
  role: string;
  x: number;
  y: number;
  Icon: typeof Satellite;
}

const AGENT_NODES: AgentMeta[] = [
  {
    id: 'ingest',
    name: '01. Ingest & Co-Registration',
    role: 'Synchronizes pre/post satellite orthophotos and UAV camera telemetry.',
    x: 140,
    y: 95,
    Icon: Satellite,
  },
  {
    id: 'vision',
    name: '02. Vision Detection',
    role: 'Multimodal Gemini Vision extraction of structural damage, flooding, and debris.',
    x: 420,
    y: 95,
    Icon: ScanEye,
  },
  {
    id: 'georef',
    name: '03. Georeferencing & GIS',
    role: 'Projects bounding boxes to WGS84 and validates RMSE against the 10m target.',
    x: 700,
    y: 95,
    Icon: Compass,
  },
  {
    id: 'triage',
    name: '04. Risk & Triage',
    role: 'Scores affected sectors by structural failure, inundation depth, and population.',
    x: 700,
    y: 285,
    Icon: ShieldAlert,
  },
  {
    id: 'rescue',
    name: '05. Rescue & Routing',
    role: 'Computes hazard-bypass corridors and matches SAR, medical, and shelter assets.',
    x: 420,
    y: 285,
    Icon: Route,
  },
  {
    id: 'synthesis',
    name: '06. SitRep Synthesis',
    role: 'Compiles executive intelligence reports, GeoJSON layers, and CSV target tables.',
    x: 140,
    y: 285,
    Icon: FileCheck2,
  },
];

const EDGES: Array<{ from: AgentNodeId; to: AgentNodeId }> = [
  { from: 'ingest', to: 'vision' },
  { from: 'vision', to: 'georef' },
  { from: 'georef', to: 'triage' },
  { from: 'triage', to: 'rescue' },
  { from: 'rescue', to: 'synthesis' },
  { from: 'synthesis', to: 'ingest' },
];

export function AgentNetworkView({
  scenario,
  onAllocationsUpdated,
}: AgentNetworkViewProps) {
  const [selectedAgent, setSelectedAgent] = useState<AgentNodeId>('vision');
  const [activeHop, setActiveHop] = useState<number>(0);
  const [isRunning, setIsRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [messages, setMessages] = useState<AgentMessage[]>([]);
  const [synthesisNote, setSynthesisNote] = useState<string>('');
  const [modelUsed, setModelUsed] = useState<string>('gemini-4-hydrogen');

  // Subtle deterministic step indicator across active edges
  useEffect(() => {
    const interval = window.setInterval(() => {
      setActiveHop((prev) => (prev + 1) % EDGES.length);
    }, 1600);
    return () => window.clearInterval(interval);
  }, []);

  const runLivePipeline = async () => {
    setIsRunning(true);
    setError(null);
    try {
      const res = await fetch('/api/agents/orchestrate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scenarioId: scenario.id }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Agent orchestration failed.');
      }
      setMessages(data.messages || []);
      setSynthesisNote(data.synthesisNote || '');
      setModelUsed(data.modelUsed || 'gemini-4-hydrogen');
      if (data.allocations && onAllocationsUpdated) {
        onAllocationsUpdated(data.allocations);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to execute agent pipeline.');
    } finally {
      setIsRunning(false);
    }
  };

  const activeNodeMeta =
    AGENT_NODES.find((n) => n.id === selectedAgent) ?? AGENT_NODES[0];
  const nodeMessages = messages.filter(
    (m) => m.from === selectedAgent || m.to === selectedAgent,
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-100">
            Six-Agent Intelligence Network
          </h1>
          <p className="text-xs text-slate-400">
            Coordinated satellite ingest, multimodal vision detection, 10m-target georeferencing, triage, and rescue routing
          </p>
        </div>

        <button
          type="button"
          onClick={runLivePipeline}
          disabled={isRunning}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-cyan-500 text-slate-950 rounded hover:bg-cyan-400 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
        >
          {isRunning ? (
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
          ) : (
            <Play className="w-4 h-4" aria-hidden="true" />
          )}
          <span>{isRunning ? 'Synchronizing Agents...' : 'Run Live Agent Pipeline'}</span>
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="p-4 bg-red-950/50 border border-red-700/60 rounded-lg text-sm text-red-200"
        >
          {error}
        </div>
      )}

      {/* Topology Diagram + Agent Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        <section
          aria-label="Multi-agent communication graph"
          className="xl:col-span-8 bg-[#0B1221] border border-slate-800 rounded-lg p-5 flex flex-col justify-between"
        >
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-mono text-slate-400">
              Active Theatre: {scenario.region}
            </span>
            <span className="text-xs font-mono text-cyan-400">
              Engine: {modelUsed}
            </span>
          </div>

          <div className="w-full overflow-x-auto">
            <svg
              viewBox="0 0 840 380"
              className="w-full h-auto min-w-[620px]"
              role="img"
              aria-label="Diagram of six collaborating disaster response AI agents"
            >
              <defs>
                <marker
                  id="arrow-cyan"
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#22D3EE" />
                </marker>
                <marker
                  id="arrow-muted"
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#475569" />
                </marker>
              </defs>

              {/* Directed Edges */}
              {EDGES.map((edge, idx) => {
                const fromNode = AGENT_NODES.find((n) => n.id === edge.from)!;
                const toNode = AGENT_NODES.find((n) => n.id === edge.to)!;
                const isActive = idx === activeHop || isRunning;

                const dx = toNode.x - fromNode.x;
                const dy = toNode.y - fromNode.y;
                const len = Math.hypot(dx, dy) || 1;
                const pad = 68;
                const x1 = fromNode.x + (dx / len) * pad;
                const y1 = fromNode.y + (dy / len) * (Math.abs(dy) > Math.abs(dx) ? 44 : pad);
                const x2 = toNode.x - (dx / len) * pad;
                const y2 = toNode.y - (dy / len) * (Math.abs(dy) > Math.abs(dx) ? 44 : pad);

                return (
                  <g key={`${edge.from}-${edge.to}`}>
                    <line
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      stroke={isActive ? '#22D3EE' : '#334155'}
                      strokeWidth={isActive ? 2.5 : 1.5}
                      strokeDasharray={isActive ? '6 4' : undefined}
                      markerEnd={isActive ? 'url(#arrow-cyan)' : 'url(#arrow-muted)'}
                    />
                  </g>
                );
              })}

              {/* 6 Agent Nodes */}
              {AGENT_NODES.map((node, idx) => {
                const isSelected = node.id === selectedAgent;
                const isHighlighted =
                  EDGES[activeHop]?.from === node.id || EDGES[activeHop]?.to === node.id;

                return (
                  <g
                    key={node.id}
                    transform={`translate(${node.x}, ${node.y})`}
                    onClick={() => setSelectedAgent(node.id)}
                    className="cursor-pointer"
                    role="button"
                    tabIndex={0}
                    aria-label={`Inspect ${node.name}`}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedAgent(node.id);
                      }
                    }}
                  >
                    <rect
                      x={-112}
                      y={-42}
                      width={224}
                      height={84}
                      rx={8}
                      fill={isSelected ? '#0F223A' : '#080D1A'}
                      stroke={
                        isSelected
                          ? '#22D3EE'
                          : isHighlighted
                            ? '#38BDF8'
                            : '#1E293B'
                      }
                      strokeWidth={isSelected ? 2 : 1.25}
                    />
                    <text
                      x={-94}
                      y={-12}
                      fill="#94A3B8"
                      fontSize="10"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      AGENT 0{idx + 1}
                    </text>
                    <text
                      x={-94}
                      y={10}
                      fill="#F1F5F9"
                      fontSize="13"
                      fontWeight="600"
                      fontFamily="Chakra Petch, sans-serif"
                    >
                      {node.name.replace(/^\d+\.\s*/, '')}
                    </text>
                    <text
                      x={-94}
                      y={28}
                      fill={isHighlighted ? '#22D3EE' : '#64748B'}
                      fontSize="10"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {messages.length > 0 ? 'SYNCED' : isHighlighted ? 'TRANSMITTING' : 'STANDBY'}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          {synthesisNote && (
            <div className="mt-4 pt-3 border-t border-slate-800 text-xs text-cyan-200">
              <span className="font-mono text-cyan-400 mr-2">SYNTHESIS BRIEF:</span>
              {synthesisNote}
            </div>
          )}
        </section>

        {/* Agent Detail Panel */}
        <aside className="xl:col-span-4 bg-[#0B1221] border border-slate-800 rounded-lg p-5 space-y-4">
          <div className="flex items-center gap-3 border-b border-slate-800 pb-3">
            <div className="p-2 rounded bg-cyan-500/10 border border-cyan-500/30 text-cyan-300">
              <activeNodeMeta.Icon className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display text-base font-semibold text-slate-100">
                {activeNodeMeta.name}
              </h2>
              <div className="text-xs font-mono text-slate-400">
                Role Specification
              </div>
            </div>
          </div>

          <p className="text-sm text-slate-300 leading-relaxed">
            {activeNodeMeta.role}
          </p>

          <div className="pt-3 border-t border-slate-800 space-y-3">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Agent Exchanges</span>
              <Cpu className="w-3.5 h-3.5 text-cyan-400" aria-hidden="true" />
            </div>

            {nodeMessages.length === 0 ? (
              <div className="p-3 rounded bg-[#080D1A] border border-slate-800 text-xs text-slate-400">
                Click &ldquo;Run Live Agent Pipeline&rdquo; to execute real multi-agent reasoning and inspect live payload metrics for this node.
              </div>
            ) : (
              <div className="space-y-2.5">
                {nodeMessages.map((msg) => (
                  <div
                    key={msg.id}
                    className="p-3 rounded bg-[#080D1A] border border-slate-800 space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-xs font-mono">
                      <span className="text-cyan-300">
                        {msg.from} &rarr; {msg.to}
                      </span>
                      <span className="text-slate-400 tabular-nums">
                        {msg.latencyMs} ms
                      </span>
                    </div>
                    <div className="text-xs font-medium text-slate-100">
                      {msg.topic}
                    </div>
                    <p className="text-xs text-slate-300">{msg.summary}</p>
                    <div className="flex flex-wrap gap-3 pt-1 text-xs font-mono text-slate-400">
                      {Object.entries(msg.payloadMetrics).map(([k, v]) => (
                        <span key={k}>
                          {k}: <strong className="text-slate-200">{v}</strong>
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Full Inter-Agent Message Log */}
      {messages.length > 0 && (
        <section className="bg-[#0B1221] border border-slate-800 rounded-lg overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-800">
            <h2 className="font-display text-base font-semibold text-slate-100">
              Agent Communication Ledger
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 bg-[#080D1A] text-slate-400">
                  <th className="py-2.5 px-4 font-medium">Channel</th>
                  <th className="py-2.5 px-4 font-medium">Topic</th>
                  <th className="py-2.5 px-4 font-medium">Operational Summary</th>
                  <th className="py-2.5 px-4 font-medium text-right">Latency</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {messages.map((msg) => (
                  <tr key={msg.id} className="hover:bg-slate-800/30">
                    <td className="py-2.5 px-4 font-mono text-cyan-300 whitespace-nowrap">
                      {msg.from} &rarr; {msg.to}
                    </td>
                    <td className="py-2.5 px-4 font-medium text-slate-200">
                      {msg.topic}
                    </td>
                    <td className="py-2.5 px-4 text-slate-300">{msg.summary}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-400">
                      {msg.latencyMs} ms
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
