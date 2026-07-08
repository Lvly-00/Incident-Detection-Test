import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Grid,
  Card,
  Text,
  Group,
  SimpleGrid,
  Badge,
  Table,
  Progress,
  Button,
  Title,
  Stack,
  Box,
  Paper,
  ThemeIcon,
} from '@mantine/core';
import { useQuery } from '@tanstack/react-query';
import {
  TriangleAlert,
  Camera,
  Lightbulb,
  Bell,
  Clock,
  List,
  BarChart3,
} from 'lucide-react';
import {
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { incidentsAPI, camerasAPI, notificationsAPI, recommendationsAPI, analyticsAPI } from '../services/api';
import { formatRelativeTime, formatConfidence, formatDuration } from '../utils/helpers';
import { INCIDENT_COLORS, SEVERITY_COLORS, STATUS_COLORS } from '../utils/constants';

export default function DashboardPage() {
  const navigate = useNavigate();

  const { data: dashboardStats } = useQuery({
    queryKey: ['dashboard-stats'],
    queryFn: async () => {
      const [incidents, cameras, pendingRecs] = await Promise.all([
        incidentsAPI.dashboardStats(),
        camerasAPI.list(),
        recommendationsAPI.list({ is_accepted: 'null' }).catch(() => ({ data: { count: 0 } })),
      ]);

      const stats = incidents.data;
      const camData = cameras.data;
      const recData = pendingRecs.data;

      return {
        active_incidents: stats.active_incidents || 0,
        total_cameras: camData.count || camData.length || 0,
        online_cameras: Array.isArray(camData)
          ? camData.filter((c: any) => c.status === 'Online').length
          : camData.results?.filter((c: any) => c.status === 'Online').length || 0,
        pending_recommendations: recData.count || recData.length || 0,
        today_incidents: stats.today_incidents || 0,
        avg_response_time: stats.avg_response_time || 0,
      };
    },
    refetchInterval: 15000,
  });

  const { data: recentIncidents } = useQuery({
    queryKey: ['recent-incidents'],
    queryFn: async () => {
      const res = await incidentsAPI.list({ ordering: '-detected_at', limit: 10 });
      return res.data.results || res.data;
    },
    refetchInterval: 15000,
  });

  const { data: incidentSummary } = useQuery({
    queryKey: ['incident-summary'],
    queryFn: async () => {
      const res = await analyticsAPI.incidentSummary();
      return res.data;
    },
    refetchInterval: 30000,
  });

  const { data: recentNotifications } = useQuery({
    queryKey: ['recent-notifications'],
    queryFn: async () => {
      const res = await notificationsAPI.list({ limit: 5, ordering: '-created_at' });
      return res.data.results || res.data;
    },
    refetchInterval: 15000,
  });

  const statsCards = [
    {
      label: 'Active Incidents',
      value: dashboardStats?.active_incidents || 0,
      icon: TriangleAlert,
      color: 'red',
      path: '/incidents?status=Detected,Verified,Responding',
    },
    {
      label: 'Total Cameras',
      value: `${dashboardStats?.online_cameras || 0}/${dashboardStats?.total_cameras || 0}`,
      icon: Camera,
      color: 'blue',
      path: '/cameras',
    },
    {
      label: 'Pending Recommendations',
      value: dashboardStats?.pending_recommendations || 0,
      icon: Lightbulb,
      color: 'yellow',
      path: '/recommendations',
    },
    {
      label: "Today's Incidents",
      value: dashboardStats?.today_incidents || 0,
      icon: Bell,
      color: 'orange',
      path: '/incidents',
    },
    {
      label: 'Avg Response Time',
      value: dashboardStats?.avg_response_time ? formatDuration(dashboardStats.avg_response_time) : 'N/A',
      icon: Clock,
      color: 'grape',
      path: '/analytics',
    },
  ];

  const statusData = incidentSummary?.by_status
    ? incidentSummary.by_status.map((item: any) => ({
        name: item.status || item.incident_type || item.severity || item.name,
        value: item.count || item.value,
        color: STATUS_COLORS[item.status || item.name] || '#888',
      }))
    : [];

  const severityData = incidentSummary?.by_severity
    ? incidentSummary.by_severity.map((item: any) => ({
        name: item.severity || item.name,
        value: item.count || item.value,
        color: SEVERITY_COLORS[item.severity || item.name] || '#888',
      }))
    : [];

  return (
    <Box p="md">
      <Group justify="space-between" mb="lg">
        <Title order={3}>Dashboard</Title>
        <Group>
          <Button
            variant="light"
            color="red"
            leftSection={<TriangleAlert size={16} />}
            onClick={() => navigate('/incidents')}
          >
            View Active Incidents
          </Button>
          <Button
            variant="light"
            leftSection={<BarChart3 size={16} />}
            onClick={() => navigate('/analytics')}
          >
            Analytics
          </Button>
        </Group>
      </Group>

      <SimpleGrid cols={{ base: 1, sm: 2, md: 3, lg: 5 }} mb="xl">
        {statsCards.map((card) => (
          <Card
            key={card.label}
            withBorder
            padding="md"
            radius="md"
            style={{ cursor: 'pointer' }}
            onClick={() => navigate(card.path)}
          >
            <Group justify="space-between" mb="xs">
              <Text size="xs" c="dimmed" tt="uppercase" fw={700}>
                {card.label}
              </Text>
              <ThemeIcon color={card.color} variant="light" size="sm">
                <card.icon size={14} />
              </ThemeIcon>
            </Group>
            <Text fw={700} size="xl">
              {card.value}
            </Text>
          </Card>
        ))}
      </SimpleGrid>

      <Grid>
        <Grid.Col span={{ base: 12, md: 8 }}>
          <Card withBorder padding="md" radius="md" mb="md">
            <Group justify="space-between" mb="md">
              <Text fw={600} size="sm">
                Recent Incidents
              </Text>
              <Button
                variant="subtle"
                size="xs"
                rightSection={<List size={14} />}
                onClick={() => navigate('/incidents')}
              >
                View All
              </Button>
            </Group>
            <Table striped highlightOnHover>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Type</Table.Th>
                  <Table.Th>Severity</Table.Th>
                  <Table.Th>Status</Table.Th>
                  <Table.Th>Confidence</Table.Th>
                  <Table.Th>Time</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {Array.isArray(recentIncidents) && recentIncidents.length > 0 ? (
                  recentIncidents.slice(0, 8).map((inc: any) => (
                    <Table.Tr
                      key={inc.id}
                      style={{ cursor: 'pointer' }}
                      onClick={() => navigate(`/incidents/${inc.id}`)}
                    >
                      <Table.Td>
                        <Badge
                          color={INCIDENT_COLORS[inc.incident_type] || 'gray'}
                          variant="light"
                          size="sm"
                        >
                          {inc.incident_type?.replace('_', ' ')}
                        </Badge>
                      </Table.Td>
                      <Table.Td>
                        <Badge color={SEVERITY_COLORS[inc.severity]} variant="filled" size="sm">
                          {inc.severity}
                        </Badge>
                      </Table.Td>
                      <Table.Td>
                        <Badge color={STATUS_COLORS[inc.status]} variant="light" size="sm">
                          {inc.status}
                        </Badge>
                      </Table.Td>
                      <Table.Td>
                        <Group gap="xs">
                          <Progress
                            value={inc.confidence_score * 100}
                            size="sm"
                            color={inc.confidence_score > 0.7 ? 'red' : inc.confidence_score > 0.5 ? 'yellow' : 'blue'}
                            style={{ flex: 1 }}
                          />
                          <Text size="xs">{formatConfidence(inc.confidence_score)}</Text>
                        </Group>
                      </Table.Td>
                      <Table.Td>
                        <Text size="xs">{formatRelativeTime(inc.detected_at)}</Text>
                      </Table.Td>
                    </Table.Tr>
                  ))
                ) : (
                  <Table.Tr>
                    <Table.Td colSpan={5}>
                      <Text ta="center" c="dimmed" py="xl">
                        No incidents detected yet
                      </Text>
                    </Table.Td>
                  </Table.Tr>
                )}
              </Table.Tbody>
            </Table>
          </Card>
        </Grid.Col>

        <Grid.Col span={{ base: 12, md: 4 }}>
          <Card withBorder padding="md" radius="md" mb="md">
            <Text fw={600} size="sm" mb="md">
              Incident Status Distribution
            </Text>
            {statusData.length > 0 ? (
              <ResponsiveContainer width="100%" height={200}>
                <PieChart>
                  <Pie
                    data={statusData}
                    cx="50%"
                    cy="50%"
                    innerRadius={50}
                    outerRadius={80}
                    paddingAngle={2}
                    dataKey="value"
                  >
                    {statusData.map((entry: any, index: number) => (
                      <Cell key={`cell-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <Text ta="center" c="dimmed" py="xl">
                No data available
              </Text>
            )}
            <Stack gap="xs" mt="sm">
              {statusData.map((item: any) => (
                <Group key={item.name} justify="space-between" gap="xs">
                  <Group gap="xs">
                    <Box w={10} h={10} style={{ borderRadius: '50%', backgroundColor: item.color }} />
                    <Text size="xs">{item.name}</Text>
                  </Group>
                  <Text size="xs" fw={600}>
                    {item.value}
                  </Text>
                </Group>
              ))}
            </Stack>
          </Card>

          <Card withBorder padding="md" radius="md" mb="md">
            <Text fw={600} size="sm" mb="md">
              Recent Notifications
            </Text>
            <Stack gap="xs">
              {Array.isArray(recentNotifications) && recentNotifications.length > 0 ? (
                recentNotifications.slice(0, 5).map((notif: any) => (
                  <Paper key={notif.id} p="xs" withBorder>
                    <Group justify="space-between" mb={4}>
                      <Badge
                        color={notif.priority === 'Critical' ? 'red' : notif.priority === 'High' ? 'orange' : 'blue'}
                        size="sm"
                        variant="dot"
                      >
                        {notif.notification_type}
                      </Badge>
                      <Text size="xs" c="dimmed">
                        {formatRelativeTime(notif.created_at)}
                      </Text>
                    </Group>
                    <Text size="sm">{notif.title}</Text>
                  </Paper>
                ))
              ) : (
                <Text ta="center" c="dimmed" py="md" size="sm">
                  No recent notifications
                </Text>
              )}
            </Stack>
            {Array.isArray(recentNotifications) && recentNotifications.length > 0 && (
              <Button
                variant="subtle"
                size="xs"
                fullWidth
                mt="xs"
                onClick={() => navigate('/notifications')}
              >
                View All Notifications
              </Button>
            )}
          </Card>

          <Card withBorder padding="md" radius="md">
            <Text fw={600} size="sm" mb="md">
              Severity Distribution
            </Text>
            {severityData.length > 0 ? (
              <ResponsiveContainer width="100%" height={150}>
                <BarChart data={severityData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#333" />
                  <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 10 }} />
                  <Tooltip />
                  <Bar dataKey="value">
                    {severityData.map((entry: any, index: number) => (
                      <Cell key={`cell-${index}`} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <Text ta="center" c="dimmed" py="xl">
                No data available
              </Text>
            )}
          </Card>
        </Grid.Col>
      </Grid>
    </Box>
  );
}
