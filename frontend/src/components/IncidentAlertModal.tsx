import { Modal, Text, Badge, Button, Group, Stack, Image, Box, Divider } from '@mantine/core';
import { useNavigate } from 'react-router-dom';
import { TriangleAlert, Eye, X } from 'lucide-react';
import { useAlert } from '../contexts/AlertContext';
import { playAlertSound } from '../utils/sounds';
import { useEffect } from 'react';

const TYPE_COLORS: Record<string, string> = {
  Fire: '#FF4444',
  Smoke: '#FF8800',
  Vehicle_Accident: '#FFD700',
  Crowd_Formation: '#AA00FF',
  Flooded_Street: '#0088FF',
  Road_Obstruction: '#FF6600',
  Gun: '#FF0000',
};

const SEVERITY_COLORS: Record<string, string> = {
  Critical: 'red',
  High: 'orange',
  Medium: 'yellow',
  Low: 'gray',
};

export default function IncidentAlertModal() {
  const { alert, dismissAlert } = useAlert();
  const navigate = useNavigate();

  useEffect(() => {
    if (alert) {
      playAlertSound(alert.severity);
    }
  }, [alert]);

  const handleViewDetails = () => {
    if (alert) {
      navigate(`/incidents/${alert.incidentId}`);
      dismissAlert();
    }
  };

  const typeColor = alert ? (TYPE_COLORS[alert.incidentType] || '#FF4444') : '#FF4444';
  const severityColor = alert ? (SEVERITY_COLORS[alert.severity] || 'red') : 'red';

  return (
    <Modal
      opened={!!alert}
      onClose={dismissAlert}
      centered
      size="md"
      withCloseButton={false}
      closeOnClickOutside={false}
      closeOnEscape={false}
      overlayProps={{ backgroundOpacity: 0.7, blur: 3 }}
      styles={{
        header: { display: 'none' },
        body: { padding: 0 },
        content: {
          background: '#1A1B1E',
          border: `2px solid ${typeColor}`,
          overflow: 'hidden',
        },
      }}
    >
      {alert && (
        <Stack gap={0}>
          {/* Alert Header */}
          <Box
            style={{
              background: `linear-gradient(135deg, ${typeColor}22, ${typeColor}11)`,
              borderBottom: `1px solid ${typeColor}44`,
              padding: '16px 20px',
            }}
          >
            <Group justify="space-between" align="center">
              <Group gap="sm">
                <Box
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: '50%',
                    background: `${typeColor}33`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    animation: 'pulse 1.5s ease-in-out infinite',
                  }}
                >
                  <TriangleAlert size={22} color={typeColor} />
                </Box>
                <Stack gap={2}>
                  <Text fw={700} size="lg" c="white">
                    {alert.incidentType.replace(/_/g, ' ')} Detected
                  </Text>
                  <Text size="xs" c="dimmed">
                    {alert.cameraName}
                  </Text>
                </Stack>
              </Group>
              <Button
                variant="subtle"
                size="compact-sm"
                c="dimmed"
                onClick={dismissAlert}
                p={4}
              >
                <X size={18} />
              </Button>
            </Group>
          </Box>

          {/* Evidence Image */}
          {alert.evidenceUrl && (
            <Box px={20} pt={16}>
              <Image
                src={alert.evidenceUrl}
                alt="Incident evidence"
                radius="md"
                fit="cover"
                h={220}
                style={{
                  border: `1px solid ${typeColor}44`,
                }}
                fallbackSrc="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='400' height='200'%3E%3Crect fill='%231A1B1E' width='400' height='200'/%3E%3Ctext fill='%23555' x='50%25' y='50%25' dominant-baseline='middle' text-anchor='middle' font-family='sans-serif'%3ENo image available%3C/text%3E%3C/svg%3E"
              />
            </Box>
          )}

          {/* Details */}
          <Stack gap="sm" px={20} pt={16} pb={8}>
            <Group gap="xs">
              <Badge color={severityColor} variant="light" size="lg">
                {alert.severity}
              </Badge>
              <Badge color="dark" variant="outline" size="lg">
                {Math.round(alert.confidence * 100)}% confidence
              </Badge>
            </Group>
            <Text size="sm" c="dimmed">
              Detected at {new Date(alert.detectedAt).toLocaleString()}
            </Text>
          </Stack>

          <Divider mx={20} my={4} color="#373A40" />

          {/* Action Buttons */}
          <Group px={20} py={16} justify="flex-end" gap="sm">
            <Button
              variant="default"
              color="gray"
              onClick={dismissAlert}
              leftSection={<X size={16} />}
            >
              Dismiss
            </Button>
            <Button
              color={typeColor}
              onClick={handleViewDetails}
              leftSection={<Eye size={16} />}
              styles={{
                root: {
                  background: typeColor,
                  '&:hover': { background: `${typeColor}CC` },
                },
              }}
            >
              View Details
            </Button>
          </Group>
        </Stack>
      )}

      <style>{`
        @keyframes pulse {
          0%, 100% { opacity: 1; transform: scale(1); }
          50% { opacity: 0.7; transform: scale(1.1); }
        }
      `}</style>
    </Modal>
  );
}
