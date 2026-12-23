import React, { useEffect, useState } from "react";
import { Box, Button, Card, CardContent, Chip, Divider, Stack, Typography } from "@mui/material";
import SendOutlinedIcon from "@mui/icons-material/SendOutlined";
import ViewInArOutlinedIcon from "@mui/icons-material/ViewInArOutlined";
import { apiFetch } from "../api";
import { MLModel, Workspace } from "../types";

export const ModelsPage: React.FC<{
  ws: Workspace;
  query: string;
  onProposeModel: (m: MLModel) => void;
}> = ({ ws, query, onProposeModel }) => {
  const [models, setModels] = useState<MLModel[]>([]);

  useEffect(() => {
    apiFetch<MLModel[]>(`/api/workspaces/${ws.id}/models`)
      .then(setModels)
      .catch(() => {});
  }, [ws.id]);

  const filtered = models.filter(
    (m) => !query || m.name.toLowerCase().includes(query) || m.framework.toLowerCase().includes(query)
  );

  return (
    <Stack spacing={3}>
      <Box>
        <Typography variant="h5">Models</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
          Các mô hình đã huấn luyện, phiên bản và chỉ số của team <strong>{ws.name}</strong>.
        </Typography>
      </Box>

      <Box sx={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))", gap: 2 }}>
        {filtered.map((m) => (
          <Card key={m.id} sx={{ minWidth: 0, "&:hover": { borderColor: "#BDC1C6", boxShadow: "0 4px 12px rgba(60,64,67,0.08)" } }}>
            <CardContent>
              <Stack direction="row" spacing={1} sx={{ alignItems: "flex-start", justifyContent: "space-between" }}>
                <Stack direction="row" spacing={1.25} sx={{ alignItems: "center", minWidth: 0, flex: 1 }}>
                  <Box sx={{ width: 36, height: 36, borderRadius: 2, bgcolor: "#F1F3F4", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                    <ViewInArOutlinedIcon fontSize="small" />
                  </Box>
                  <Box sx={{ minWidth: 0, flex: 1 }}>
                    <Stack direction="row" spacing={0.75} sx={{ alignItems: "center", flexWrap: "wrap" }}>
                      <Typography variant="subtitle2" sx={{ fontFamily: "monospace", wordBreak: "break-word" }}>{m.name}</Typography>
                      <Chip size="small" label={`v${m.version}`} sx={{ height: 20, fontSize: 10.5, flexShrink: 0 }} />
                    </Stack>
                    <Typography variant="caption" color="text.secondary">{m.framework} · {m.task}</Typography>
                  </Box>
                </Stack>
                <Chip
                  size="small"
                  label={m.stage.toUpperCase()}
                  color={m.stage === "production" ? "success" : m.stage === "staging" ? "warning" : "default"}
                  sx={{ height: 22, fontSize: 10.5, flexShrink: 0 }}
                />
              </Stack>

              <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5, fontSize: 12.5 }}>
                {m.description}
              </Typography>

              <Stack direction="row" sx={{ flexWrap: "wrap", gap: 0.75, mt: 1.5 }}>
                {Object.entries(m.metrics).map(([k, v]) => (
                  <Chip key={k} size="small" variant="outlined" label={`${k}: ${v}`} sx={{ fontFamily: "monospace", fontSize: 11 }} />
                ))}
              </Stack>

              <Divider sx={{ my: 1.5 }} />
              <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between" }}>
                <Typography variant="caption" color="text.secondary">
                  Dataset: <strong>{m.dataset_name || "—"}</strong>
                </Typography>
                <Button size="small" variant="outlined" startIcon={<SendOutlinedIcon />} onClick={() => onProposeModel(m)}>
                  Đề xuất duyệt
                </Button>
              </Stack>
            </CardContent>
          </Card>
        ))}
      </Box>
    </Stack>
  );
};
