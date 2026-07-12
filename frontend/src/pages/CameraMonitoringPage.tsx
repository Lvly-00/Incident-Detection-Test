import { useState, useRef, useEffect, useCallback } from 'react';
import {
  Card,
  Text,
  Group,
  Badge,
  Button,
  Modal,
  TextInput,
  Select,
  NumberInput,
  ActionIcon,
  SimpleGrid,
  Title,
  Stack,
  Box,
  Menu,
  Paper,
  LoadingOverlay,
  Switch,
  Loader,
} from '@mantine/core';
import { useForm } from '@mantine/form';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { notifications } from '@mantine/notifications';
import {
  Camera,
  Plus,
  Trash2,
  Pencil,
  CameraOff,
  Maximize,
  Image,
  RefreshCcw,
  MoreVertical,
  MapPin,
  Video,
  Map,
  Search,
  Phone,
  PhoneCall,
  Copy,
  AlertTriangle,
} from 'lucide-react';
import { MapContainer, TileLayer, Marker, Popup, useMap } from 'react-leaflet';
import L from 'leaflet';
import { camerasAPI, zonesAPI, aiAPI, incidentsAPI, contactsAPI, apiBaseUrl } from '../services/api';
import { formatRelativeTime } from '../utils/helpers';
import { useAlert } from '../contexts/AlertContext';
import type { EmergencyContact } from '../types';

const SEVERITY_COLORS: Record<string, string> = {
  Fire: '#FF0000',
  Smoke: '#FF8800',
  Vehicle_Accident: '#FFD700',
  Crowd_Formation: '#AA00FF',
  Flooded_Street: '#0088FF',
  Road_Obstruction: '#FF6600',
  Gun: '#FF0000',
};

const VALID_INCIDENT_TYPES = new Set([
  'Fire', 'Smoke', 'Vehicle_Accident', 'Crowd_Formation',
  'Flooded_Street', 'Road_Obstruction', 'Gun',
]);

function DetectionOverlay({ videoRef, cameraId, streamType, source, cameraName }: { videoRef: React.RefObject<HTMLVideoElement | null>; cameraId: number; streamType: string; source?: string; cameraName?: string }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const detectionsRef = useRef<any[]>([]);
  const intervalRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reportedTypes = useRef<Set<string>>(new Set());
  const mountedRef = useRef(true);
  const { pushAlert } = useAlert();

  const detectAndCapture = useCallback(async () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const isRtsp = streamType === 'RTSP' || streamType === 'YOUTUBE';

    if (!isRtsp && (!video || video.readyState < 2)) return;

    const w = isRtsp ? canvas.clientWidth : (video!.videoWidth || video!.clientWidth);
    const h = isRtsp ? canvas.clientHeight : (video!.videoHeight || video!.clientHeight);
    if (w === 0 || h === 0) return;
    canvas.width = w;
    canvas.height = h;

    try {
      let allDetections: any[] = [];

      if (isRtsp) {
        const res = await aiAPI.detectOnCamera(cameraId);
        allDetections = res.data || [];
        if (Array.isArray(allDetections) && allDetections.length > 0 && allDetections[0].detections) {
          allDetections = allDetections[0].detections;
        }
      } else {
        const temp = document.createElement('canvas');
        temp.width = w;
        temp.height = h;
        const ctx = temp.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(video!, 0, 0, w, h);
        const blob = await new Promise<Blob | null>((resolve) => temp.toBlob(resolve, 'image/jpeg', 0.7));
        if (!blob) return;
        const file = new File([blob], 'frame.jpg', { type: 'image/jpeg' });
        const res = await aiAPI.detectFrame(file, cameraId);
        allDetections = res.data || [];
      }

      detectionsRef.current = allDetections.filter(
        (d: any) => d.camera_id > 0 && d.camera_id === cameraId
      );
      drawDetections(canvas, detectionsRef.current, w, h);
      if (detectionsRef.current.length === 0) return;

      let evidenceBlob: Blob | null = null;

      if (isRtsp) {
        try {
          const frameRes = await aiAPI.getFrame(cameraId);
          const rawBlob = frameRes.data as Blob;
          const img = await createImageBitmap(rawBlob);
          const evCanvas = document.createElement('canvas');
          evCanvas.width = img.width;
          evCanvas.height = img.height;
          const evCtx = evCanvas.getContext('2d');
          if (evCtx) {
            evCtx.drawImage(img, 0, 0);
            drawDetections(evCanvas, detectionsRef.current, img.width, img.height, false);
            evidenceBlob = await new Promise<Blob | null>((resolve) => evCanvas.toBlob(resolve, 'image/jpeg', 0.85));
          }
        } catch (frameErr) {
          console.warn('Failed to get frame for evidence:', frameErr);
        }
      } else {
        const evidenceCanvas = document.createElement('canvas');
        evidenceCanvas.width = w;
        evidenceCanvas.height = h;
        const ectx = evidenceCanvas.getContext('2d');
        if (!ectx) return;
        ectx.drawImage(video!, 0, 0, w, h);
        drawDetections(evidenceCanvas, detectionsRef.current, w, h, false);
        evidenceBlob = await new Promise<Blob | null>((resolve) => evidenceCanvas.toBlob(resolve, 'image/jpeg', 0.85));
      }

      if (!evidenceBlob) return;
      const evidenceFile = new File([evidenceBlob], 'evidence.jpg', { type: 'image/jpeg' });
      const apiUrl = import.meta.env.VITE_API_URL || '/api';
      const apiOrigin = apiUrl.replace(/\/api\/?$/, '') || '';

      for (const d of detectionsRef.current) {
        const key = `${d.incident_type}-${cameraId}`;
        if (d.confidence > 0.3 && VALID_INCIDENT_TYPES.has(d.incident_type) && !reportedTypes.current.has(key)) {
          try {
            const fd = new FormData();
            fd.append('incident_type', d.incident_type);
            fd.append('confidence_score', String(d.confidence));
            fd.append('camera_id', String(cameraId));
            fd.append('bbox', JSON.stringify(d.bbox));
            fd.append('evidence', evidenceFile, 'evidence.jpg');
            if (d.crowd_size != null) fd.append('crowd_size', String(d.crowd_size));
            const res = await incidentsAPI.createFromDetection(fd);
            reportedTypes.current.add(key);

            const incidentData = res.data;
            console.log('[Detection] Incident created:', incidentData);
            if (incidentData?.id) {
              let evUrl: string | null = null;
              if (incidentData.evidence_image) {
                evUrl = incidentData.evidence_image.startsWith('http')
                  ? incidentData.evidence_image
                  : `${apiOrigin}${incidentData.evidence_image.startsWith('/') ? '' : '/'}${incidentData.evidence_image}`;
              }
              pushAlert({
                incidentId: incidentData.id,
                incidentType: incidentData.incident_type || d.incident_type,
                confidence: incidentData.confidence_score || d.confidence,
                severity: incidentData.severity || 'Medium',
                cameraName: incidentData.camera_name || cameraName || `Camera ${cameraId}`,
                evidenceUrl: evUrl,
                detectedAt: incidentData.detected_at || new Date().toISOString(),
              });
            }
          } catch (err: any) {
            const status = err?.response?.status;
            console.warn(`Failed to create incident from detection (${status || 'network'}):`, err?.message || err);
            if (status === 429) {
              console.warn('Rate limited — will retry next cycle');
            }
          }
        }
      }
    } catch {
      if (canvas) {
        const ctx2 = canvas.getContext('2d');
        if (ctx2) ctx2.clearRect(0, 0, canvas.width, canvas.height);
      }
    }
  }, [cameraId, streamType, videoRef, cameraName, pushAlert]);

  const scheduleNext = useCallback(() => {
    intervalRef.current = setTimeout(async () => {
      await detectAndCapture();
      if (mountedRef.current) scheduleNext();
    }, 3000);
  }, [detectAndCapture]);

  useEffect(() => {
    mountedRef.current = true;

    detectAndCapture();
    scheduleNext();

    return () => {
      mountedRef.current = false;
      if (intervalRef.current) clearTimeout(intervalRef.current);
    };
  }, [cameraId, streamType, source, detectAndCapture, scheduleNext]);

  return (
    <canvas
      ref={canvasRef}
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        width: '100%',
        height: '100%',
        pointerEvents: 'none',
      }}
    />
  );
}

function drawDetections(canvas: HTMLCanvasElement, detections: any[], w: number, h: number, clearBg = true) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  if (clearBg) ctx.clearRect(0, 0, canvas.width, canvas.height);
  const sx = canvas.width / w;
  const sy = canvas.height / h;

  const validDetections = detections.filter((d: any) => VALID_INCIDENT_TYPES.has(d.incident_type));

  for (const d of validDetections) {
    const [x1, y1, x2, y2] = d.bbox || [0, 0, 0, 0];
    const color = SEVERITY_COLORS[d.incident_type] || '#FFFFFF';
    const rx = x1 * sx;
    const ry = y1 * sy;
    const rw = (x2 - x1) * sx;
    const rh = (y2 - y1) * sy;
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.strokeRect(rx, ry, rw, rh);
    ctx.fillStyle = color;
    const label = `${d.incident_type} ${(d.confidence * 100).toFixed(0)}%`;
    ctx.font = 'bold 14px sans-serif';
    const tw = ctx.measureText(label).width;
    ctx.fillRect(rx, ry - 22, tw + 10, 22);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(label, rx + 5, ry - 6);
  }

  if (validDetections.length > 0) {
    const counts: Record<string, number> = {};
    for (const d of validDetections) {
      counts[d.incident_type] = (counts[d.incident_type] || 0) + 1;
    }
    const summary = Object.entries(counts)
      .map(([type, count]) => `${count} ${type}${count > 1 ? 's' : ''}`)
      .join(' | ');
    const ts = new Date().toLocaleTimeString();
    const frameLabel = `${ts} | ${validDetections.length} detected: ${summary}`;
    ctx.font = 'bold 13px monospace';
    const flw = ctx.measureText(frameLabel).width;
    const barH = 26;
    ctx.fillStyle = 'rgba(0,0,0,0.7)';
    ctx.fillRect(0, 0, flw + 16, barH);
    ctx.fillStyle = validDetections.some(d => ['Fire', 'Smoke', 'Vehicle_Accident', 'Flooded_Street', 'Crowd_Formation'].includes(d.incident_type)) ? '#FF4444' : '#00CC88';
    ctx.fillText(frameLabel, 8, 18);
  }
}

function extractYouTubeId(url: string): string | null {
  try {
    const u = new URL(url);
    if (u.hostname.includes('youtu.be')) return u.pathname.slice(1).split('/')[0] || null;
    if (u.searchParams.has('v')) return u.searchParams.get('v');
    const parts = u.pathname.split('/');
    const liveIdx = parts.indexOf('live');
    if (liveIdx !== -1 && parts[liveIdx + 1]) return parts[liveIdx + 1];
    const embedIdx = parts.indexOf('embed');
    if (embedIdx !== -1 && parts[embedIdx + 1]) return parts[embedIdx + 1];
  } catch {}
  return null;
}

function CameraFeed({ camera }: { camera: any }) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [hasError, setHasError] = useState(false);
  const [streamUrl, setStreamUrl] = useState<string>('');
  const [registered, setRegistered] = useState(false);
  const [useEmbedFallback, setUseEmbedFallback] = useState(false);
  const retryRef = useRef(0);

  useEffect(() => {
    setStreamUrl('');
    retryRef.current = 0;
    setHasError(false);
    setRegistered(false);
    setUseEmbedFallback(false);

    const isAI = camera.stream_type === 'RTSP' || camera.stream_type === 'YOUTUBE';
    if (isAI) {
      aiAPI.registerCamera({
        camera_id: camera.id,
        source: camera.rtsp_url,
        stream_type: camera.stream_type === 'YOUTUBE' ? 'YOUTUBE' : 'RTSP',
      }).then(() => {
        setRegistered(true);
      }).catch(() => {
        if (camera.stream_type === 'YOUTUBE') {
          setUseEmbedFallback(true);
        } else {
          setHasError(true);
        }
      });
    } else {
      const token = localStorage.getItem('access_token');
      setStreamUrl(`${apiBaseUrl}/cameras/${camera.id}/stream/?token=${encodeURIComponent(token || '')}`);
      setRegistered(true);
    }

    return () => {
      if (isAI) {
        aiAPI.deregisterCamera(camera.id).catch(() => {});
      }
    };
  }, [camera.id, camera.rtsp_url, camera.stream_type]);

  useEffect(() => {
    if (registered && (camera.stream_type === 'RTSP' || camera.stream_type === 'YOUTUBE')) {
      const token = localStorage.getItem('access_token');
      setStreamUrl(aiAPI.getVideoStream(camera.id, token || ''));
    }
  }, [registered, camera.id, camera.stream_type]);

  const handleError = () => {
    const maxRetries = camera.stream_type === 'YOUTUBE' ? 5 : 2;
    if (retryRef.current < maxRetries) {
      retryRef.current += 1;
      setTimeout(() => {
        if (camera.stream_type === 'RTSP' || camera.stream_type === 'YOUTUBE') {
          const token = localStorage.getItem('access_token');
          setStreamUrl(aiAPI.getVideoStream(camera.id, token || '') + '&t=' + Date.now());
        }
      }, 1000 * retryRef.current);
    } else {
      if (camera.stream_type === 'YOUTUBE') {
        setUseEmbedFallback(true);
      } else {
        setHasError(true);
      }
    }
  };

  if (camera.stream_type === 'EMBED') {
    const url = camera.rtsp_url || '';
    const isDirectVideo = /\.(mp4|webm|mov|ogg)(\?|$)/i.test(url) || url.includes('cloudinary.com/') && url.includes('/video/');
    if (isDirectVideo) {
      return (
        <Box style={{ width: '100%', height: '100%', position: 'relative' }}>
          <video
            ref={videoRef}
            key={url}
            src={url}
            crossOrigin="anonymous"
            autoPlay
            loop
            muted
            playsInline
            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            onError={handleError}
          />
          <DetectionOverlay videoRef={videoRef} cameraId={camera.id} streamType="EMBED" cameraName={camera.name} />
        </Box>
      );
    }
    return (
      <Box style={{ width: '100%', height: '100%', position: 'relative' }}>
        <iframe
          src={camera.rtsp_url}
          style={{ width: '100%', height: '100%', border: 'none' }}
          sandbox="allow-scripts allow-same-origin allow-popups"
          allowFullScreen
          title={camera.name}
        />
      </Box>
    );
  }

  if (useEmbedFallback && camera.stream_type === 'YOUTUBE') {
    const ytId = extractYouTubeId(camera.rtsp_url);
    if (ytId) {
      return (
        <Box style={{ width: '100%', height: '100%', position: 'relative' }}>
          <iframe
            src={`https://www.youtube.com/embed/${ytId}?autoplay=1&mute=1`}
            style={{ width: '100%', height: '100%', border: 'none' }}
            allow="autoplay; encrypted-media"
            allowFullScreen
            title={camera.name}
          />
          <Box pos="absolute" bottom={4} left={4} style={{ background: 'rgba(0,0,0,0.7)', borderRadius: 4, padding: '2px 6px' }}>
            <Text size="xs" c="yellow">AI detection unavailable — embed mode</Text>
          </Box>
        </Box>
      );
    }
  }

  if (hasError) {
    return (
      <Box ta="center">
        <Video size={48} color="#444" />
        <Text size="xs" c="dimmed" mt="xs">Stream unavailable</Text>
      </Box>
    );
  }

  if (!registered || !streamUrl) {
    return (
      <Box ta="center">
        <Loader size="sm" color="blue" />
        <Text size="xs" c="dimmed" mt="xs">Connecting...</Text>
      </Box>
    );
  }

  if (camera.stream_type === 'RTSP' || camera.stream_type === 'YOUTUBE') {
    return (
      <Box
        ref={containerRef}
        style={{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden' }}
      >
        <img
          ref={imgRef}
          src={streamUrl}
          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
          onError={handleError}
          alt={camera.name}
        />
        <DetectionOverlay videoRef={videoRef} cameraId={camera.id} streamType={camera.stream_type} source={camera.rtsp_url} cameraName={camera.name} />
      </Box>
    );
  }

  return (
    <Box
      ref={containerRef}
      style={{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden' }}
    >
      <video
        ref={videoRef}
        key={streamUrl}
        src={streamUrl}
        autoPlay
        loop
        muted
        playsInline
        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
        onError={handleError}
      />
      <DetectionOverlay videoRef={videoRef} cameraId={camera.id} streamType={camera.stream_type} cameraName={camera.name} />
    </Box>
  );
}

export default function CameraMonitoringPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [fullscreenCamera, setFullscreenCamera] = useState<any>(null);
  const [editingCamera, setEditingCamera] = useState<any>(null);
  const [showMap, setShowMap] = useState(false);
  const [emergencyModalOpen, setEmergencyModalOpen] = useState(false);
  const cameraParam = searchParams.get('camera');

  const { data: cameras, isLoading } = useQuery({
    queryKey: ['cameras'],
    queryFn: async () => {
      const res = await camerasAPI.list();
      return res.data.results || res.data;
    },
    refetchInterval: 10000,
  });

  useEffect(() => {
    if (cameraParam && cameras) {
      const cam = (Array.isArray(cameras) ? cameras : []).find((c: any) => String(c.id) === cameraParam);
      if (cam) setFullscreenCamera(cam);
    }
  }, [cameraParam, cameras]);

  const { data: zones } = useQuery({
    queryKey: ['zones'],
    queryFn: async () => {
      const res = await zonesAPI.list();
      return res.data.results || res.data;
    },
  });

  const { data: emergencyContacts } = useQuery({
    queryKey: ['emergency-contacts-all'],
    queryFn: async () => {
      const res = await contactsAPI.list();
      return (res.data.results || res.data) as EmergencyContact[];
    },
  });

  const addMutation = useMutation({
    mutationFn: (data: any) => camerasAPI.create(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['cameras'] });
      notifications.show({ title: 'Success', message: 'Camera added successfully', color: 'green' });
      setAddModalOpen(false);
      form.reset();
    },
    onError: (err: any) => {
      notifications.show({ title: 'Error', message: err.response?.data?.detail || 'Failed to add camera', color: 'red' });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => camerasAPI.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['cameras'] });
      notifications.show({ title: 'Success', message: 'Camera deleted', color: 'green' });
    },
    onError: (err: any) => {
      notifications.show({ title: 'Error', message: 'Failed to delete camera', color: 'red' });
    },
  });

  const snapshotMutation = useMutation({
    mutationFn: (id: number) => camerasAPI.snapshot(id),
    onSuccess: () => {
      notifications.show({ title: 'Snapshot', message: 'Snapshot captured', color: 'blue' });
    },
  });

  const form = useForm<{ name: string; rtsp_url: string; stream_type: string; location_name: string; latitude: number; longitude: number; zone: number | null; is_active: boolean }>({
    initialValues: {
      name: '',
      rtsp_url: '',
      stream_type: 'RTSP',
      location_name: '',
      latitude: 0,
      longitude: 0,
      zone: null as number | null,
      is_active: true,
    },
    validate: {
      name: (v: string) => (!v ? 'Name is required' : null),
      rtsp_url: (v: string) => (!v ? 'URL is required' : null),
    },
  });

  const statusBadge = (status: string) => {
    const colors: Record<string, string> = { Online: 'green', Offline: 'gray', Error: 'red' };
    return (
      <Badge color={colors[status] || 'gray'} variant="dot" size="sm">{status}</Badge>
    );
  };

  return (
    <Box p="md">
      <Group justify="space-between" mb="lg">
        <Title order={3}>CCTV Camera Monitoring</Title>
        <Group>
          <Button
            variant="subtle"
            color="red"
            leftSection={<Phone size={16} />}
            onClick={() => setEmergencyModalOpen(true)}
          >Emergency</Button>
          <Button
            variant={showMap ? 'filled' : 'light'}
            leftSection={showMap ? <Search size={16} /> : <Map size={16} />}
            onClick={() => setShowMap(!showMap)}
          >{showMap ? 'List View' : 'Map View'}</Button>
          <Button
            leftSection={<Plus size={16} />}
            onClick={() => { form.reset(); setAddModalOpen(true); }}
          >Add Camera</Button>
        </Group>
      </Group>

      {showMap ? (
        <CameraMap cameras={cameras} setFullscreenCamera={setFullscreenCamera} />
      ) : (
        <>
      <SimpleGrid cols={{ base: 1, sm: 2, lg: 3, xl: 4 }} spacing="md">
        {Array.isArray(cameras) && cameras.map((camera: any) => (
          <Card key={camera.id} withBorder padding="0" radius="md" style={{ overflow: 'hidden' }}>
            <Box
              pos="relative"
              style={{
                height: 200,
                backgroundColor: '#1a1a1a',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                overflow: 'hidden',
              }}
              onClick={() => setFullscreenCamera(camera)}
            >
              <LoadingOverlay visible={false} />
              <CameraFeed camera={camera} />
              <Box pos="absolute" top={8} left={8}>{statusBadge(camera.status)}</Box>
              <Box pos="absolute" bottom={8} left={8}>
                <Badge size="sm" variant="filled" color="dark">{camera.stream_type}</Badge>
              </Box>
              <Box pos="absolute" top={8} right={8} onClick={(e) => e.stopPropagation()}>
                <Menu shadow="md" width={150}>
                  <Menu.Target>
                    <ActionIcon variant="filled" color="dark" size="sm"><MoreVertical size={14} /></ActionIcon>
                  </Menu.Target>
                  <Menu.Dropdown>
                    <Menu.Item leftSection={<Maximize size={14} />} onClick={() => setFullscreenCamera(camera)}>Fullscreen</Menu.Item>
                    <Menu.Item leftSection={<Image size={14} />} onClick={() => snapshotMutation.mutate(camera.id)}>Snapshot</Menu.Item>
                    <Menu.Item leftSection={<Pencil size={14} />} onClick={() => { setEditingCamera(camera); form.setValues(camera); setAddModalOpen(true); }}>Edit</Menu.Item>
                    <Menu.Item leftSection={<RefreshCcw size={14} />}>Reconnect</Menu.Item>
                    <Menu.Divider />
                    <Menu.Item color="red" leftSection={<Trash2 size={14} />} onClick={() => deleteMutation.mutate(camera.id)}>Delete</Menu.Item>
                  </Menu.Dropdown>
                </Menu>
              </Box>
            </Box>
            <Box p="sm">
              <Group justify="space-between" mb="xs">
                <Text fw={600} size="sm" lineClamp={1}>{camera.name}</Text>
              </Group>
              {camera.location_name && (
                <Group gap="xs" mb="xs">
                  <MapPin size={12} color="#666" />
                  <Text size="xs" c="dimmed" lineClamp={1}>{camera.location_name}</Text>
                </Group>
              )}
              <Group justify="space-between">
                <Text size="xs" c="dimmed">Last seen: {camera.last_seen ? formatRelativeTime(camera.last_seen) : 'Never'}</Text>
              </Group>
            </Box>
          </Card>
        ))}
      </SimpleGrid>

      {(!cameras || (Array.isArray(cameras) && cameras.length === 0)) && (
        <Paper p="xl" ta="center" withBorder>
          <Camera size={48} color="#444" />
          <Text mt="md" size="lg" fw={500}>No Cameras Added</Text>
          <Text size="sm" c="dimmed" mb="md">Add your first camera to start monitoring</Text>
          <Button leftSection={<Plus size={16} />} onClick={() => { form.reset(); setAddModalOpen(true); }}>Add Camera</Button>
        </Paper>
      )}
        </>
      )}

      <Modal opened={addModalOpen} onClose={() => { setAddModalOpen(false); setEditingCamera(null); }} title={editingCamera ? 'Edit Camera' : 'Add Camera'} size="lg">
        <form onSubmit={form.onSubmit((values) => {
          if (editingCamera) {
            camerasAPI.update(editingCamera.id, values).then(() => {
              queryClient.invalidateQueries({ queryKey: ['cameras'] });
              notifications.show({ title: 'Success', message: 'Camera updated', color: 'green' });
              setAddModalOpen(false);
              setEditingCamera(null);
            }).catch(() => {
              notifications.show({ title: 'Error', message: 'Update failed', color: 'red' });
            });
          } else {
            addMutation.mutate(values);
          }
        })}>
          <Stack>
            <TextInput label="Camera Name" required {...form.getInputProps('name')} />
            <TextInput
              label="Stream URL"
              required
              {...form.getInputProps('rtsp_url')}
              placeholder={form.values.stream_type === 'HTTP' ? 'http://example.com/video.mp4' : form.values.stream_type === 'MP4' ? 'path/to/video.mp4' : form.values.stream_type === 'EMBED' ? 'https://www.skylinewebcams.com/...' : form.values.stream_type === 'YOUTUBE' ? 'https://www.youtube.com/watch?v=...' : 'rtsp://...'}
              description={form.values.stream_type === 'HTTP' ? 'Direct video URL (.mp4, .avi)' : form.values.stream_type === 'MP4' ? 'File path to MP4 video on server' : form.values.stream_type === 'EMBED' ? 'Paste the URL of a webcam webpage to embed it in an iframe' : form.values.stream_type === 'YOUTUBE' ? 'Paste a YouTube live stream or video URL for AI detection testing' : 'RTSP camera stream URL'}
            />
            <Select label="Stream Type" data={[{ value: 'RTSP', label: 'RTSP Stream' }, { value: 'HTTP', label: 'HTTP Stream' }, { value: 'MP4', label: 'MP4 Video File' }, { value: 'YOUTUBE', label: 'YouTube Video' }, { value: 'EMBED', label: 'Embedded Web Page' }]} {...form.getInputProps('stream_type')} />
            <TextInput label="Location Name" {...form.getInputProps('location_name')} placeholder="e.g., Barangay Hall Entrance" />
            <Group grow>
              <NumberInput label="Latitude" {...form.getInputProps('latitude')} decimalScale={6} />
              <NumberInput label="Longitude" {...form.getInputProps('longitude')} decimalScale={6} />
            </Group>
            <Select label="Barangay Zone" data={Array.isArray(zones) ? zones.map((z: any) => ({ value: String(z.id), label: z.name })) : []} placeholder="Select zone" clearable {...form.getInputProps('zone')} value={form.values.zone?.toString()} onChange={(v: string | null) => form.setFieldValue('zone', v ? Number(v) : null)} />
            <Switch label="Active" {...form.getInputProps('is_active', { type: 'checkbox' })} />
            <Group justify="flex-end" mt="md">
              <Button variant="subtle" onClick={() => { setAddModalOpen(false); setEditingCamera(null); }}>Cancel</Button>
              <Button type="submit" loading={addMutation.isPending}>{editingCamera ? 'Update' : 'Add'} Camera</Button>
            </Group>
          </Stack>
        </form>
      </Modal>

      <Modal opened={!!fullscreenCamera} onClose={() => setFullscreenCamera(null)} title={fullscreenCamera?.name} size="100%" styles={{ body: { padding: 0 } }}>
          {fullscreenCamera && (
            <Box style={{ height: '80vh', backgroundColor: '#000', display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative' }}>
              <Box style={{ position: 'relative', maxWidth: '100%', maxHeight: '100%' }}>
                <FullscreenVideo camera={fullscreenCamera} />
              </Box>
            </Box>
          )}
      </Modal>

      <Modal
        opened={emergencyModalOpen}
        onClose={() => setEmergencyModalOpen(false)}
        title="Emergency Contacts"
        size="lg"
      >
        <Stack>
          <Group justify="space-between" mb="xs">
            <Text size="sm" c="dimmed">Tap a number to call</Text>
            <Button
              size="sm"
              variant="light"
              color="red"
              leftSection={<Plus size={14} />}
              onClick={() => navigate('/settings?tab=contacts')}
            >
              Manage Contacts
            </Button>
          </Group>
          <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
            {Array.isArray(emergencyContacts) && emergencyContacts.filter((c: any) => c.is_active).map((contact: any) => (
              <Card key={contact.id} withBorder padding="md" radius="md">
                <Group gap="xs" mb="xs">
                  <PhoneCall size={18} color="#e74c3c" />
                  <Text fw={600} size="sm">{contact.name}</Text>
                </Group>
                <Badge size="sm" variant="light" color="red" mb="sm">{contact.incident_type.replace(/_/g, ' ')}</Badge>
                <Text
                  size="xl" fw={700} ff="monospace" mb="sm" ta="center"
                  style={{ cursor: 'pointer', userSelect: 'all' }}
                  onClick={() => {
                    navigator.clipboard.writeText(contact.phone_number);
                    notifications.show({ title: 'Copied', message: `${contact.phone_number} — paste into Phone Link to call`, color: 'blue', autoClose: 5000 });
                  }}
                >{contact.phone_number}</Text>
                <Group grow>
                  <Button
                    variant="filled"
                    color="red"
                    size="lg"
                    leftSection={<Phone size={16} />}
                    onClick={() => {
                      const num = contact.phone_number;
                      navigator.clipboard.writeText(num);
                      // Try multiple Windows call protocols in parallel
                      const protocols = [`tel:${num}`, `ms-call:${num}`, `ms-phone:${num}`, `callto:${num}`];
                      const iframe = document.createElement('iframe');
                      iframe.style.display = 'none';
                      document.body.appendChild(iframe);
                      let idx = 0;
                      const tryNext = () => {
                        if (idx < protocols.length) {
                          try { iframe.src = protocols[idx]; } catch {}
                          idx++;
                          setTimeout(tryNext, 300);
                        } else {
                          document.body.removeChild(iframe);
                        }
                      };
                      tryNext();
                      window.location.href = `tel:${num}`;
                      notifications.show({
                        title: 'Number Copied!',
                        message: `Opening Phone Link... ${num}`,
                        color: 'blue',
                        autoClose: 6000,
                      });
                    }}
                  >Call Now</Button>
                  <Button
                    variant="light"
                    color="gray"
                    size="lg"
                    leftSection={<Copy size={16} />}
                    onClick={() => {
                      navigator.clipboard.writeText(contact.phone_number);
                      notifications.show({ title: 'Copied', message: `${contact.phone_number} copied to clipboard`, color: 'green' });
                    }}
                  >Copy</Button>
                </Group>
              </Card>
            ))}
            {(!emergencyContacts || emergencyContacts.length === 0) && (
              <Paper p="xl" ta="center" withBorder style={{ gridColumn: '1 / -1' }}>
                <Phone size={48} color="#444" />
                <Text mt="md" size="sm" c="dimmed">No emergency contacts configured</Text>
                <Button
                  variant="light"
                  color="red"
                  mt="sm"
                  onClick={() => navigate('/settings?tab=contacts')}
                >
                  Go to Settings to add
                </Button>
              </Paper>
            )}
          </SimpleGrid>
        </Stack>
      </Modal>
    </Box>
  );
}

const APALIT_COORDS: [number, number] = [14.9530, 120.7650];

function CameraMap({ cameras, setFullscreenCamera }: { cameras: any; setFullscreenCamera: (c: any) => void }) {
  const camList = Array.isArray(cameras) ? cameras : [];
  const withCoords = camList.filter((c: any) => c.latitude && c.longitude);

  const statusColor = (status: string) => {
    switch (status) {
      case 'Online': return '#2ecc71';
      case 'Error': return '#e74c3c';
      default: return '#95a5a6';
    }
  };

  function FitBoundsOnData() {
    const map = useMap();
    if (withCoords.length > 0) {
      const bounds = L.latLngBounds(withCoords.map((c: any) => [c.latitude, c.longitude]));
      map.fitBounds(bounds, { padding: [50, 50] });
    } else {
      map.setView(APALIT_COORDS, 14);
    }
    return null;
  }

  return (
    <Paper withBorder style={{ height: '65vh', borderRadius: 'var(--mantine-radius-md)', overflow: 'hidden' }}>
      <MapContainer
        center={APALIT_COORDS}
        zoom={14}
        style={{ height: '100%', width: '100%' }}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <FitBoundsOnData />
        {withCoords.map((camera: any) => (
          <Marker
            key={camera.id}
            position={[camera.latitude, camera.longitude]}
            icon={L.divIcon({
              className: '',
              html: `<div style="width:20px;height:20px;background:${statusColor(camera.status)};border:3px solid #fff;border-radius:50%;box-shadow:0 1px 4px rgba(0,0,0,0.4)"></div>`,
              iconSize: [20, 20],
              iconAnchor: [10, 10],
            })}
          >
            <Popup>
              <Stack gap="xs">
                <Text fw={600} size="sm">{camera.name}</Text>
                <Group gap="xs">
                  <Badge color={camera.status === 'Online' ? 'green' : camera.status === 'Error' ? 'red' : 'gray'} variant="dot" size="sm">{camera.status}</Badge>
                  <Badge size="sm" variant="filled" color="dark">{camera.stream_type}</Badge>
                </Group>
                {camera.location_name && <Text size="xs" c="dimmed">{camera.location_name}</Text>}
                <Text size="xs" c="dimmed" ff="monospace">{camera.latitude.toFixed(4)}, {camera.longitude.toFixed(4)}</Text>
                <Button size="xs" fullWidth onClick={() => setFullscreenCamera(camera)}>View Camera</Button>
              </Stack>
            </Popup>
          </Marker>
        ))}
      </MapContainer>
    </Paper>
  );
}

function FullscreenVideo({ camera }: { camera: any }) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [hasError, setHasError] = useState(false);
  const [streamUrl, setStreamUrl] = useState<string>('');
  const retryRef = useRef(0);

  const buildStreamUrl = () => {
    if (camera.stream_type === 'RTSP' || camera.stream_type === 'YOUTUBE') {
      const token = localStorage.getItem('access_token');
      return aiAPI.getVideoStream(camera.id, token || '');
    }
    const token = localStorage.getItem('access_token');
    return `${apiBaseUrl}/cameras/${camera.id}/stream/?token=${encodeURIComponent(token || '')}`;
  };

  useEffect(() => {
    setStreamUrl(buildStreamUrl());
    retryRef.current = 0;
    setHasError(false);
  }, [camera.id]);

  const handleError = () => {
    if (retryRef.current < 2) {
      retryRef.current += 1;
      setTimeout(() => setStreamUrl(buildStreamUrl()), 1000 * retryRef.current);
    } else {
      setHasError(true);
    }
  };

  if (camera.stream_type === 'EMBED') {
    return (
      <Box style={{ width: '100%', height: '100%', position: 'relative' }}>
        <iframe
          src={camera.rtsp_url}
          style={{ width: '100%', height: '80vh', border: 'none' }}
          sandbox="allow-scripts allow-same-origin allow-popups"
          allowFullScreen
          title={camera.name}
        />
      </Box>
    );
  }

  if (hasError) {
    return (
      <Box ta="center">
        <Video size={64} color="#444" />
        <Text size="lg" c="dimmed" mt="md">Stream unavailable</Text>
      </Box>
    );
  }

  if (camera.stream_type === 'RTSP' || camera.stream_type === 'YOUTUBE') {
    return (
      <Box style={{ position: 'relative', width: '100%', height: '80vh' }}>
        <img
          src={streamUrl}
          style={{ width: '100%', height: '100%', objectFit: 'contain' }}
          onError={handleError}
          alt={camera.name}
        />
        <DetectionOverlay videoRef={videoRef} cameraId={camera.id} streamType={camera.stream_type} source={camera.rtsp_url} />
      </Box>
    );
  }

  return (
    <Box style={{ position: 'relative', width: '100%', height: '100%' }}>
      <video
        ref={videoRef}
        key={streamUrl}
        src={streamUrl}
        autoPlay
        loop
        muted
        playsInline
        controls
        style={{ maxWidth: '100%', maxHeight: '80vh', display: 'block' }}
        onError={handleError}
      />
      <DetectionOverlay videoRef={videoRef} cameraId={camera.id} streamType={camera.stream_type} />
    </Box>
  );
}
