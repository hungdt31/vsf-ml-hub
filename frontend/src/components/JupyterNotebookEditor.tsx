import React, { useEffect, useState } from "react";
import {
  Box,
  Button,
  Chip,
  CircularProgress,
  Divider,
  IconButton,
  Paper,
  Stack,
  Tooltip,
  Typography,
} from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import ArrowDownwardIcon from "@mui/icons-material/ArrowDownward";
import ArrowUpwardIcon from "@mui/icons-material/ArrowUpward";
import CodeIcon from "@mui/icons-material/Code";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutlined";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import FastForwardIcon from "@mui/icons-material/FastForward";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import RestartAltIcon from "@mui/icons-material/RestartAlt";
import SaveOutlinedIcon from "@mui/icons-material/SaveOutlined";
import SubjectIcon from "@mui/icons-material/Subject";
import { apiFetch } from "../api";
import { Notebook, NotebookCell } from "../types";

interface Props {
  workspaceId: string;
  notebook: Notebook;
  onSaved: () => void;
  onToast: (t: "ok" | "err", m: string) => void;
}

function renderMarkdownPreview(src: string) {
  return src.split("\n").map((raw, i) => {
    const line = raw.trim();
    if (!line) return <Box key={i} sx={{ height: 6 }} />;
    if (line.startsWith("### ")) {
      return (
        <Typography key={i} variant="subtitle2" sx={{ mt: 1, fontWeight: 700 }}>
          {line.slice(4)}
        </Typography>
      );
    }
    if (line.startsWith("## ")) {
      return (
        <Typography key={i} variant="subtitle1" sx={{ mt: 1, fontWeight: 700 }}>
          {line.slice(3)}
        </Typography>
      );
    }
    if (line.startsWith("# ")) {
      return (
        <Typography key={i} variant="h6" sx={{ mt: 0.5, fontWeight: 700 }}>
          {line.slice(2)}
        </Typography>
      );
    }
    const parts = (line.startsWith("- ") ? line.slice(2) : raw).split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
    const nodes = parts.map((p, idx) => {
      if (p.startsWith("**") && p.endsWith("**")) return <strong key={idx}>{p.slice(2, -2)}</strong>;
      if (p.startsWith("`") && p.endsWith("`"))
        return (
          <Box
            component="code"
            key={idx}
            sx={{ bgcolor: "#F1F3F4", px: 0.7, py: 0.2, borderRadius: 1, fontFamily: "monospace", fontSize: 12 }}
          >
            {p.slice(1, -1)}
          </Box>
        );
      return <React.Fragment key={idx}>{p}</React.Fragment>;
    });
    if (line.startsWith("- ")) {
      return (
        <Box key={i} sx={{ display: "flex", alignItems: "flex-start", gap: 1, pl: 1 }}>
          <Box sx={{ width: 5, height: 5, borderRadius: "50%", bgcolor: "#202124", mt: 1 }} />
          <Typography variant="body2">{nodes}</Typography>
        </Box>
      );
    }
    return (
      <Typography key={i} variant="body2">
        {nodes}
      </Typography>
    );
  });
}

export const JupyterNotebookEditor: React.FC<Props> = ({
  workspaceId,
  notebook,
  onSaved,
  onToast,
}) => {
  const [cells, setCells] = useState<NotebookCell[]>(notebook.cells);
  const [selectedIdx, setSelectedIdx] = useState<number>(0);
  const [editingMd, setEditingMd] = useState<Record<number, boolean>>({});
  const [runningIdx, setRunningIdx] = useState<number | null>(null);
  const [execCounter, setExecCounter] = useState<number>(1);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setCells(notebook.cells);
    setSelectedIdx(0);
    setEditingMd({});
    setRunningIdx(null);
    const maxExec = Math.max(0, ...notebook.cells.map((c) => c.execution_count || 0));
    setExecCounter(maxExec + 1);
  }, [notebook.id]);

  const updateCell = (idx: number, patch: Partial<NotebookCell>) => {
    setCells((prev) => prev.map((c, i) => (i === idx ? { ...c, ...patch } : c)));
  };

  const addCell = (type: "code" | "markdown", afterIdx?: number) => {
    const pos = afterIdx !== undefined ? afterIdx + 1 : cells.length;
    const blank: NotebookCell = {
      type,
      source: type === "code" ? "# Write Python code here (Shift+Enter to run)\n" : "## Section Title\n",
      output: null,
      stderr: null,
      execution_count: null,
    };
    setCells((prev) => [...prev.slice(0, pos), blank, ...prev.slice(pos)]);
    setSelectedIdx(pos);
    if (type === "markdown") setEditingMd((p) => ({ ...p, [pos]: true }));
  };

  const deleteCell = (idx: number) => {
    if (cells.length <= 1) return;
    setCells((prev) => prev.filter((_, i) => i !== idx));
    setSelectedIdx(Math.max(0, idx - 1));
  };

  const moveCell = (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= cells.length) return;
    setCells((prev) => {
      const next = [...prev];
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
    setSelectedIdx(target);
  };

  const toggleCellType = (idx: number) => {
    const current = cells[idx];
    const nextType = current.type === "code" ? "markdown" : "code";
    updateCell(idx, { type: nextType, output: null, stderr: null, execution_count: null });
    if (nextType === "markdown") setEditingMd((p) => ({ ...p, [idx]: true }));
  };

  const runCell = async (idx: number, counterOverride?: number): Promise<number> => {
    const cell = cells[idx];
    if (!cell) return counterOverride ?? execCounter;
    if (cell.type === "markdown") {
      setEditingMd((p) => ({ ...p, [idx]: false }));
      return counterOverride ?? execCounter;
    }
    const count = counterOverride ?? execCounter;
    setRunningIdx(idx);
    try {
      const res = await apiFetch<{
        status: "ok" | "error";
        output: string;
        stderr: string;
        execution_count: number;
        duration_ms: number;
      }>(`/api/workspaces/${workspaceId}/notebooks/${notebook.id}/execute`, {
        method: "POST",
        body: JSON.stringify({ source: cell.source, execution_count: count }),
      });
      updateCell(idx, {
        output: res.output || null,
        stderr: res.stderr || null,
        execution_count: res.execution_count,
        duration_ms: res.duration_ms,
      });
      setExecCounter(count + 1);
      return count + 1;
    } catch (err: unknown) {
      updateCell(idx, {
        stderr: err instanceof Error ? err.message : "Execution failed",
        execution_count: count,
      });
      return count + 1;
    } finally {
      setRunningIdx(null);
    }
  };

  const runAll = async () => {
    let nextCount = execCounter;
    for (let i = 0; i < cells.length; i++) {
      setSelectedIdx(i);
      nextCount = await runCell(i, nextCount);
    }
  };

  const restartAndClear = () => {
    setCells((prev) =>
      prev.map((c) => ({ ...c, output: null, stderr: null, execution_count: null, duration_ms: null }))
    );
    setExecCounter(1);
    onToast("ok", "Đã khởi động lại Kernel và xóa toàn bộ Output.");
  };

  const saveVersion = async () => {
    setSaving(true);
    try {
      await apiFetch(`/api/workspaces/${workspaceId}/notebooks/${notebook.id}`, {
        method: "PUT",
        body: JSON.stringify({
          title: notebook.title,
          description: notebook.description,
          cells: cells.map((c) => ({
            type: c.type,
            source: c.source,
            output: c.output ?? null,
            execution_count: c.execution_count ?? null,
          })),
        }),
      });
      onToast("ok", `Đã lưu phiên bản "${notebook.title}".`);
      onSaved();
    } catch (err: unknown) {
      onToast("err", err instanceof Error ? err.message : "Lỗi lưu notebook");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Paper variant="outlined" sx={{ borderRadius: 3, overflow: "hidden", bgcolor: "#FFFFFF" }}>
      {/* Notebook Header */}
      <Stack
        direction="row"
        sx={{
          px: 2.5,
          py: 1.75,
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 1.5,
          borderBottom: 1,
          borderColor: "divider",
        }}
      >
        <Box>
          <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
            {notebook.title}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {notebook.description}
          </Typography>
        </Box>
        <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
          <Chip
            size="small"
            variant="outlined"
            color={runningIdx !== null ? "warning" : "success"}
            label={runningIdx !== null ? "● Python 3 · Running" : "● Python 3 · Idle"}
            sx={{ fontSize: 11, fontWeight: 600 }}
          />
          <Button
            size="small"
            variant="contained"
            disabled={saving}
            startIcon={<SaveOutlinedIcon />}
            onClick={saveVersion}
          >
            {saving ? "Saving..." : "Save Version"}
          </Button>
        </Stack>
      </Stack>

      {/* Authentic Jupyter Toolbar */}
      <Stack
        direction="row"
        spacing={1}
        sx={{
          px: 2,
          py: 1,
          bgcolor: "#F8F9FA",
          borderBottom: 1,
          borderColor: "divider",
          alignItems: "center",
          flexWrap: "wrap",
        }}
      >
        <Button
          size="small"
          variant="outlined"
          disabled={runningIdx !== null}
          startIcon={<FastForwardIcon />}
          onClick={runAll}
          sx={{ bgcolor: "#FFFFFF", fontSize: 12, py: 0.4 }}
        >
          Run All
        </Button>
        <Button
          size="small"
          variant="outlined"
          disabled={runningIdx !== null}
          startIcon={<RestartAltIcon />}
          onClick={restartAndClear}
          sx={{ bgcolor: "#FFFFFF", fontSize: 12, py: 0.4 }}
        >
          Restart & Clear
        </Button>
        <Divider orientation="vertical" flexItem sx={{ mx: 0.5 }} />
        <Button
          size="small"
          variant="outlined"
          startIcon={<AddIcon />}
          onClick={() => addCell("code", selectedIdx)}
          sx={{ bgcolor: "#FFFFFF", fontSize: 12, py: 0.4 }}
        >
          Code
        </Button>
        <Button
          size="small"
          variant="outlined"
          startIcon={<SubjectIcon />}
          onClick={() => addCell("markdown", selectedIdx)}
          sx={{ bgcolor: "#FFFFFF", fontSize: 12, py: 0.4 }}
        >
          Markdown
        </Button>
        <Box sx={{ flex: 1 }} />
        <Typography variant="caption" color="text.secondary" sx={{ display: { xs: "none", md: "block" } }}>
          Phím tắt: <code>Shift + Enter</code> để chạy cell
        </Typography>
      </Stack>

      {/* Cells List */}
      <Stack spacing={1.5} sx={{ p: 2 }}>
        {cells.map((cell, idx) => {
          const isSelected = selectedIdx === idx;
          const isRunning = runningIdx === idx;
          const isEditingMd = cell.type === "markdown" && (editingMd[idx] ?? false);
          const lineCount = Math.max(1, cell.source.split("\n").length);

          return (
            <Box
              key={idx}
              onClick={() => setSelectedIdx(idx)}
              sx={{
                position: "relative",
                display: "flex",
                gap: 1,
                p: 1,
                borderRadius: 2,
                border: "1px solid",
                borderColor: isSelected ? "#20BEFF" : "#E8EAED",
                borderLeft: isSelected ? "4px solid #20BEFF" : "4px solid transparent",
                bgcolor: isSelected ? "#FAFDFF" : "#FFFFFF",
                transition: "border-color 0.12s ease",
              }}
            >
              {/* Left Gutter: Run Button + In [N] */}
              <Stack
                sx={{
                  width: 64,
                  flexShrink: 0,
                  alignItems: "center",
                  pt: 0.5,
                  gap: 0.25,
                }}
              >
                {cell.type === "code" ? (
                  <>
                    <Tooltip title="Run Cell (Shift+Enter)">
                      <IconButton
                        size="small"
                        disabled={runningIdx !== null}
                        onClick={(e) => {
                          e.stopPropagation();
                          runCell(idx);
                        }}
                        sx={{
                          width: 28,
                          height: 28,
                          bgcolor: isSelected ? "#202124" : "#F1F3F4",
                          color: isSelected ? "#FFFFFF" : "#202124",
                          "&:hover": { bgcolor: "#20BEFF", color: "#FFFFFF" },
                        }}
                      >
                        {isRunning ? (
                          <CircularProgress size={14} color="inherit" />
                        ) : (
                          <PlayArrowIcon sx={{ fontSize: 16 }} />
                        )}
                      </IconButton>
                    </Tooltip>
                    <Typography
                      variant="caption"
                      sx={{ fontFamily: "monospace", fontSize: 11, color: "text.secondary" }}
                    >
                      [{isRunning ? "*" : cell.execution_count ?? " "}]
                    </Typography>
                  </>
                ) : (
                  <Tooltip title={isEditingMd ? "Render Markdown (Shift+Enter)" : "Edit Markdown"}>
                    <IconButton
                      size="small"
                      onClick={(e) => {
                        e.stopPropagation();
                        setEditingMd((p) => ({ ...p, [idx]: !isEditingMd }));
                      }}
                    >
                      <EditOutlinedIcon sx={{ fontSize: 16, color: "#5F6368" }} />
                    </IconButton>
                  </Tooltip>
                )}
              </Stack>

              {/* Right Cell Body */}
              <Box sx={{ flex: 1, minWidth: 0 }}>
                {/* Floating Cell Action Bar */}
                {isSelected && (
                  <Stack
                    direction="row"
                    spacing={0.25}
                    sx={{
                      position: "absolute",
                      top: -13,
                      right: 12,
                      bgcolor: "#FFFFFF",
                      border: "1px solid #DADCE0",
                      borderRadius: 9999,
                      px: 0.75,
                      py: 0.15,
                      boxShadow: "0 2px 6px rgba(60,64,67,0.12)",
                      zIndex: 5,
                    }}
                  >
                    <Tooltip title="Di chuyển lên">
                      <IconButton size="small" disabled={idx === 0} onClick={() => moveCell(idx, -1)}>
                        <ArrowUpwardIcon sx={{ fontSize: 14 }} />
                      </IconButton>
                    </Tooltip>
                    <Tooltip title="Di chuyển xuống">
                      <IconButton size="small" disabled={idx === cells.length - 1} onClick={() => moveCell(idx, 1)}>
                        <ArrowDownwardIcon sx={{ fontSize: 14 }} />
                      </IconButton>
                    </Tooltip>
                    <Tooltip title={cell.type === "code" ? "Chuyển sang Markdown" : "Chuyển sang Code"}>
                      <IconButton size="small" onClick={() => toggleCellType(idx)}>
                        {cell.type === "code" ? <SubjectIcon sx={{ fontSize: 14 }} /> : <CodeIcon sx={{ fontSize: 14 }} />}
                      </IconButton>
                    </Tooltip>
                    <Tooltip title="Thêm Code Cell bên dưới">
                      <IconButton size="small" onClick={() => addCell("code", idx)}>
                        <AddIcon sx={{ fontSize: 14 }} />
                      </IconButton>
                    </Tooltip>
                    <Tooltip title="Xóa Cell">
                      <IconButton size="small" disabled={cells.length <= 1} onClick={() => deleteCell(idx)}>
                        <DeleteOutlineIcon sx={{ fontSize: 14, color: "#C5221F" }} />
                      </IconButton>
                    </Tooltip>
                  </Stack>
                )}

                {cell.type === "markdown" ? (
                  isEditingMd ? (
                    <Box
                      component="textarea"
                      rows={Math.max(2, lineCount)}
                      spellCheck={false}
                      value={cell.source}
                      onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
                        updateCell(idx, { source: e.target.value })
                      }
                      onKeyDown={(e: React.KeyboardEvent<HTMLTextAreaElement>) => {
                        if (e.key === "Enter" && e.shiftKey) {
                          e.preventDefault();
                          setEditingMd((p) => ({ ...p, [idx]: false }));
                        }
                      }}
                      sx={{
                        width: "100%",
                        p: 1.5,
                        border: "1px solid #DADCE0",
                        borderRadius: 1.5,
                        bgcolor: "#FFFFFF",
                        fontFamily: "monospace",
                        fontSize: 12.5,
                        resize: "vertical",
                        outline: "none",
                      }}
                    />
                  ) : (
                    <Box
                      onDoubleClick={() => setEditingMd((p) => ({ ...p, [idx]: true }))}
                      sx={{ py: 0.75, px: 1, cursor: "text" }}
                    >
                      {renderMarkdownPreview(cell.source)}
                    </Box>
                  )
                ) : (
                  <>
                    {/* Authentic Kaggle/Jupyter Code Editor with Line Numbers & spellCheck=false */}
                    <Box
                      sx={{
                        display: "flex",
                        border: "1px solid #DADCE0",
                        borderRadius: 1.5,
                        bgcolor: "#F8F9FA",
                        overflow: "hidden",
                      }}
                    >
                      <Box
                        sx={{
                          py: 1.25,
                          px: 1,
                          minWidth: 32,
                          textAlign: "right",
                          userSelect: "none",
                          bgcolor: "#F1F3F4",
                          borderRight: "1px solid #E8EAED",
                          fontFamily: "monospace",
                          fontSize: 12,
                          lineHeight: "20px",
                          color: "#80868B",
                        }}
                      >
                        {Array.from({ length: lineCount }, (_, n) => (
                          <div key={n}>{n + 1}</div>
                        ))}
                      </Box>
                      <Box
                        component="textarea"
                        rows={Math.max(2, lineCount)}
                        spellCheck={false}
                        autoCapitalize="off"
                        autoCorrect="off"
                        value={cell.source}
                        onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
                          updateCell(idx, { source: e.target.value })
                        }
                        onKeyDown={(e: React.KeyboardEvent<HTMLTextAreaElement>) => {
                          if (e.key === "Enter" && e.shiftKey) {
                            e.preventDefault();
                            runCell(idx).then(() => {
                              if (idx + 1 < cells.length) setSelectedIdx(idx + 1);
                            });
                          } else if (e.key === "Tab") {
                            e.preventDefault();
                            const el = e.currentTarget;
                            const start = el.selectionStart;
                            const end = el.selectionEnd;
                            const nextVal = cell.source.slice(0, start) + "    " + cell.source.slice(end);
                            updateCell(idx, { source: nextVal });
                            requestAnimationFrame(() => {
                              el.selectionStart = el.selectionEnd = start + 4;
                            });
                          }
                        }}
                        sx={{
                          flex: 1,
                          py: 1.25,
                          px: 1.5,
                          border: "none",
                          bgcolor: "transparent",
                          color: "#202124",
                          fontFamily: '"JetBrains Mono", "Fira Code", ui-monospace, monospace',
                          fontSize: 12.5,
                          lineHeight: "20px",
                          resize: "vertical",
                          outline: "none",
                        }}
                      />
                    </Box>

                    {/* Output Block (stdout / stderr) */}
                    {(cell.output || cell.stderr) && (
                      <Box
                        sx={{
                          mt: 1,
                          p: 1.5,
                          borderRadius: 1.5,
                          border: "1px solid",
                          borderColor: cell.stderr ? "#F5C2C7" : "#E8EAED",
                          bgcolor: cell.stderr ? "#FFF5F5" : "#FFFFFF",
                        }}
                      >
                        <Stack direction="row" sx={{ justifyContent: "space-between", mb: 0.5 }}>
                          <Typography
                            variant="caption"
                            sx={{
                              fontFamily: "monospace",
                              fontWeight: 700,
                              color: cell.stderr ? "#C5221F" : "#5F6368",
                              fontSize: 10.5,
                            }}
                          >
                            {cell.stderr ? "Error" : `Out [${cell.execution_count ?? ""}]`}
                          </Typography>
                          {cell.duration_ms != null && (
                            <Typography variant="caption" color="text.secondary" sx={{ fontFamily: "monospace", fontSize: 10.5 }}>
                              {cell.duration_ms} ms
                            </Typography>
                          )}
                        </Stack>
                        <Box
                          component="pre"
                          sx={{
                            m: 0,
                            fontFamily: "monospace",
                            fontSize: 12,
                            whiteSpace: "pre-wrap",
                            color: cell.stderr ? "#B71C1C" : "#202124",
                          }}
                        >
                          {cell.stderr || cell.output}
                        </Box>
                      </Box>
                    )}
                  </>
                )}
              </Box>
            </Box>
          );
        })}
      </Stack>
    </Paper>
  );
};
