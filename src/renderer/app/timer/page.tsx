'use client';

import { useEffect, useMemo, useState, useRef, useCallback } from 'react';
import { fmtWallClock, msToHMS } from '@/lib/time';
import { validateTaskName, TASK_NAME_MAX_LEN } from '@/lib/validation';
import type { TaskModel } from '../../../main/services/task';
import type { ProjectModel } from '../../../main/services/project';
import { NotifyBox } from '@/components/Notify';
import { PomodoroModal } from '@/components/PomodoroModal';
import { LS_POMODORO_MODE } from '@/lib/constants';

type ProjectNames = {
  [key: number]: string;
}

// Constants for timer auto-stop
const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;
const ONE_MINUTE_MS = 60 * 1000;

// Pomodoro constants
const POMODORO_WORK_MS = 50 * 60 * 1000; // 50 minutes

/**
 * Play a short alert tone using the Web Audio API.
 * Falls back silently if the API is unavailable.
 */
function playPomodoroAlert(): void {
  if (typeof window === 'undefined') return;
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const AudioCtx = window.AudioContext ?? (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx() as AudioContext;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.type = 'sine';
    osc.frequency.value = 440;
    gain.gain.setValueAtTime(0.5, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 1.5);
    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + 1.5);
  } catch {
    // Audio unavailable — fail silently
  }
}

// Fallback task ID for stop operation when currentTask is missing
// Using -1 as a sentinel value that passes validation (!task?.id check)
const FALLBACK_TASK_ID = -1;

// localStorage keys for persisting timer selection across navigation
const LS_TASK_ID = 'timer-selectedTaskId';
const LS_PROJECT_ID = 'timer-selectedProjectId';
const LS_TASK_NAME = 'timer-taskName';
const LS_NEW_TASK = 'timer-newTask';

type SavedTimerSelection = {
  selectedTaskId: number | '';
  selectedProjectId: number | '';
  taskName: string;
  newTask: boolean;
};

function saveTimerSelection(
  taskId: number | '',
  projectId: number | '',
  taskName: string,
  newTask: boolean,
): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(LS_TASK_ID, String(taskId));
  localStorage.setItem(LS_PROJECT_ID, String(projectId));
  localStorage.setItem(LS_TASK_NAME, taskName);
  localStorage.setItem(LS_NEW_TASK, String(newTask));
}

/**
 * Convert epoch milliseconds to a datetime-local input string (YYYY-MM-DDTHH:mm).
 * Uses local time so the value matches what the user sees on their clock.
 */
function epochMsToDatetimeLocal(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    d.getFullYear() + '-' +
    pad(d.getMonth() + 1) + '-' +
    pad(d.getDate()) + 'T' +
    pad(d.getHours()) + ':' +
    pad(d.getMinutes())
  );
}

function loadTimerSelection(): SavedTimerSelection | null {
  if (typeof window === 'undefined') return null;
  const taskIdRaw = localStorage.getItem(LS_TASK_ID);
  const projectIdRaw = localStorage.getItem(LS_PROJECT_ID);
  if (taskIdRaw === null && projectIdRaw === null) return null;
  return {
    selectedTaskId: taskIdRaw && taskIdRaw !== '' ? Number(taskIdRaw) : '',
    selectedProjectId: projectIdRaw && projectIdRaw !== '' ? Number(projectIdRaw) : '',
    taskName: localStorage.getItem(LS_TASK_NAME) ?? '',
    newTask: localStorage.getItem(LS_NEW_TASK) === 'true',
  };
}

type RestoredSelection = {
  selectedTaskId: number | '';
  selectedProjectId: number | '';
  taskName: string;
  newTask: boolean;
  currentTask: TaskModel | null;
};

/**
 * Compute the UI state to restore from a saved localStorage selection.
 * Validates task and project IDs against the currently loaded lists so stale
 * or deleted IDs gracefully fall back to an empty selection.
 */
function computeRestoredSelection(
  saved: SavedTimerSelection,
  tasks: TaskModel[],
  projects: ProjectModel[],
): RestoredSelection {
  const taskExists =
    saved.selectedTaskId !== '' &&
    tasks.some((task) => task.id === saved.selectedTaskId);
  const projectExists =
    saved.selectedProjectId !== '' &&
    projects.some((proj) => proj.id === saved.selectedProjectId);

  if (taskExists && !saved.newTask) {
    const restoredTask = tasks.find((task) => task.id === saved.selectedTaskId) as TaskModel;
    return {
      selectedTaskId: restoredTask.id!,
      selectedProjectId: restoredTask.project_id ?? '',
      taskName: '',
      newTask: false,
      currentTask: restoredTask,
    };
  }

  if (saved.newTask || saved.taskName !== '') {
    return {
      selectedTaskId: '',
      selectedProjectId: projectExists ? saved.selectedProjectId : '',
      taskName: saved.taskName,
      newTask: true,
      currentTask: projectExists
        ? ({ name: saved.taskName, project_id: saved.selectedProjectId as number } as TaskModel)
        : ({ name: saved.taskName } as TaskModel),
    };
  }

  return { selectedTaskId: '', selectedProjectId: '', taskName: '', newTask: false, currentTask: null };
}

type LastStoppedSession = { id: number; startTs: number; endTs: number };

export default function TimerPage() {
  const [tasks, setTasks] = useState<TaskModel[]>([]);
  const [selectedTaskId, setSelectedTaskId] = useState<number | ''>('');
  const [newTask, toggleNewTask] = useState<boolean>(tasks.length === 0);
  const [taskName, setTaskName] = useState<string>('');
  const [taskNameError, setTaskNameError] = useState<string | null>(null);
  const [projects, setProjects] = useState<ProjectModel[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<number | ''>('');
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [startTs, setStartTs] = useState<number | null>(null);
  const elapsedInterval = useRef<NodeJS.Timeout | null>(null);
  const [elapsedTs, setElapsedTs] = useState<number>(0);
  const [wallClock, setWallClock] = useState<string>('');
  const [error, setError] = useState<{ title: string; body?: string } | null>(null);

  // State for the end-time correction panel shown after a session is stopped
  const [lastStoppedSession, setLastStoppedSession] = useState<LastStoppedSession | null>(null);
  const [editEndTime, setEditEndTime] = useState<string>('');
  const [editEndTimeError, setEditEndTimeError] = useState<string | null>(null);
  const [editSaved, setEditSaved] = useState<boolean>(false);
  const lastAutoStopCheck = useRef<number>(0);

  // Pomodoro state
  const [showPomodoroModal, setShowPomodoroModal] = useState<boolean>(false);
  const pomodoroEnabled = useRef<boolean>(false);
  const currentSessionId = useRef<number | null>(null);
  const pomodoroWorkStartTs = useRef<number | null>(null);
  const pomodoroAlertShown = useRef<boolean>(false);
  const pomodoroBreakStartTs = useRef<number | null>(null);

  const projectNames = useMemo<ProjectNames>(
    () => Object.fromEntries(projects.filter((p) => p.id).map((p) => [p.id, p.name])),
    [projects],
  );
  // The ref gives handlers the latest task synchronously; the state copy is what render reads.
  const currentTask = useRef<TaskModel>(null);
  const [renderedTask, setRenderedTask] = useState<TaskModel | null>(null);
  const setCurrentTask = (t: TaskModel) => {
    currentTask.current = t;
    setRenderedTask(t);
  }
  // Upper bound for the end-time input. Held in state so render stays pure.
  const [nowMs, setNowMs] = useState<number>(0);
  // Tracks whether the initial async load has completed so the persistence
  // effect does not overwrite localStorage before the restore has run.
  const initialLoadDone = useRef(false);

  /**
   * Apply a computed restoration result to component state.
   * Defined inside the component so it can close over the state setters.
   */
  const applyRestoredSelection = (saved: SavedTimerSelection | null, tasks: TaskModel[], projects: ProjectModel[]) => {
    if (!saved) {
      setSelectedTaskId('');
      setSelectedProjectId('');
      return;
    }
    const restored = computeRestoredSelection(saved, tasks, projects);
    setSelectedTaskId(restored.selectedTaskId);
    setSelectedProjectId(restored.selectedProjectId);
    setTaskName(restored.taskName);
    toggleNewTask(restored.newTask);
    if (restored.currentTask) setCurrentTask(restored.currentTask);
  };

  // const getProjectName = (id: number): string => {
  //   const proj: ProjectModel[] = projects.filter((p: ProjectModel) => p.id === id);
  //   console.log("called get project name.")
  //   return proj[0].name;
  // }

  // TODO: what about timezones? Do I need to change the DB datatype? Do I care?

  // Initial load + event hooks
  useEffect(() => {
    const load = async () => {

      try {
        // Load pomodoro setting from localStorage
        if (typeof window !== 'undefined') {
          pomodoroEnabled.current = localStorage.getItem(LS_POMODORO_MODE) === 'true';
        }

        // Guard against missing preload (window.tp) when running renderer standalone
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const t = (typeof window !== 'undefined' && (window as any).tp && (window as any).tp.getTasks) ? await (window as any).tp.getTasks() : [];
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const p = (typeof window !== 'undefined' && (window as any).tp && (window as any).tp.getProjectList) ? await (window as any).tp.getProjectList() : [];
        setProjects(p);
        // Deduplicate by task ID to guard against any duplicate entries from
        // previous sessions before this bug was fixed.
        const seen = new Set<number>();
        const deduped = (t as TaskModel[]).filter((task: TaskModel) => {
          if (task.id === undefined || seen.has(task.id)) return false;
          seen.add(task.id);
          return true;
        });
        setTasks(deduped);

        // Restore timer state if a session is running; fall back to localStorage
        if (typeof window !== 'undefined' && window.tp?.getState) {
          const state = await window.tp.getState();
          // Restore running timer regardless of whether task details are available
          if (state.running && state.startTs) {
            setIsRunning(true);
            setStartTs(state.startTs);
            // Restore session ID for pomodoro break tracking
            if (state.sessionId) currentSessionId.current = state.sessionId;
            // Pomodoro cycle starts from the session start (best approximation on restore)
            pomodoroWorkStartTs.current = state.startTs;
            if (state.currentTask?.id) {
              setCurrentTask(state.currentTask);
              setSelectedTaskId(state.currentTask.id);
              toggleNewTask(false);
              if (state.currentTask.project_id) {
                setSelectedProjectId(state.currentTask.project_id);
              }
            }
          } else {
            // No active timer – restore last-used project/task from localStorage
            applyRestoredSelection(loadTimerSelection(), t, p);
          }
        } else {
          // No IPC available – restore from localStorage when possible
          applyRestoredSelection(loadTimerSelection(), t, p);
        }
        initialLoadDone.current = true;

      } catch (e) {
        console.info("Error loading tasks and projects:", e)
        initialLoadDone.current = true;
      }
    };
    load();

    // Initialize and update wall clock
    const updateWallClock = () => {
      const now = new Date();
      // Show date and time but omit seconds
      const formatted = fmtWallClock(now.getTime()).replace(/:\d\d$/, '');
      setWallClock(formatted);
      setNowMs(now.getTime());
    };

    // Initial update
    updateWallClock();

    // Update wall clock every minute
    const wallClockInterval = setInterval(updateWallClock, 60000);

    return () => {
      clearInterval(wallClockInterval);
    };
  }, []);

  // Persist selection to localStorage so it survives navigation.
  // Guard with initialLoadDone so the first empty-state render does not
  // overwrite a previously saved selection before restoration has run.
  useEffect(() => {
    if (!initialLoadDone.current) return;
    saveTimerSelection(selectedTaskId, selectedProjectId, taskName, newTask);
  }, [selectedTaskId, selectedProjectId, taskName, newTask]);

  /**
   * Performs the actual stop operation for the timer.
   * Updates UI state only after successful stop, or when no sessions exist.
   *
   * @param showError - Whether to show error notifications to the user (default: true)
   * @returns Promise<boolean> - true if stop succeeded or no sessions existed, false on error
   */
  const performStop = useCallback(async (showError: boolean = true): Promise<boolean> => {
    try {
      if (typeof window !== 'undefined' && window.tp?.stop) {
        // The handler requires a TaskModel with an id, even though stop() closes ALL open sessions
        // When timer is running, currentTask.current should have a valid ID set by onStart
        // Use currentTask.current if it exists and has an ID
        if (!currentTask.current || !currentTask.current.id) {
          if (process.env.NODE_ENV === 'development') {
            console.error("Cannot stop timer: currentTask.current is missing or has no ID", currentTask.current);
          }
          // Still attempt to stop with a fallback task ID (handler requires it, but service doesn't use it)
          const fallbackTask = { id: FALLBACK_TASK_ID, name: '', project_id: -1 } as TaskModel;
          const stopped: boolean = await window.tp.stop(fallbackTask);
          if (stopped) {
            setIsRunning(false);
            setStartTs(null);
            setElapsedTs(0);
          }
          return stopped;
        }
        
        const stopped: boolean = await window.tp.stop(currentTask.current);

        if (stopped) {
          // Only update UI state after successful stop
          setIsRunning(false);
          setStartTs(null);
          setElapsedTs(0);
          // Reset pomodoro state on stop
          pomodoroWorkStartTs.current = null;
          pomodoroAlertShown.current = false;
          pomodoroBreakStartTs.current = null;
          currentSessionId.current = null;
          setShowPomodoroModal(false);
          // Surface the last closed session for end-time correction
          if (window.tp?.getLastClosedSession) {
            try {
              const row = await window.tp.getLastClosedSession();
              if (row && row.id && row.end_time) {
                setNowMs(Date.now());
                setLastStoppedSession({ id: row.id, startTs: row.start_time, endTs: row.end_time });
                setEditEndTime(epochMsToDatetimeLocal(row.end_time));
                setEditEndTimeError(null);
                setEditSaved(false);
              }
            } catch (fetchErr) {
              console.info('Could not fetch last closed session:', fetchErr);
            }
          }
          return true;
        } else {
          // Stop returned false - no open sessions to close
          // This might mean the timer was already stopped, so update UI anyway
          console.info("Stop returned false - no open sessions found, updating UI state");
          setIsRunning(false);
          setStartTs(null);
          setElapsedTs(0);
          pomodoroWorkStartTs.current = null;
          pomodoroAlertShown.current = false;
          pomodoroBreakStartTs.current = null;
          currentSessionId.current = null;
          setShowPomodoroModal(false);
          return true;
        }
      } else {
        // No IPC available - can't actually stop, but update UI optimistically
        setIsRunning(false);
        setStartTs(null);
        setElapsedTs(0);
        pomodoroWorkStartTs.current = null;
        pomodoroAlertShown.current = false;
        pomodoroBreakStartTs.current = null;
        currentSessionId.current = null;
        setShowPomodoroModal(false);
        return true;
      }
    } catch (e) {
      // Stop failed - keep timer running and show error
      console.error("Failed to stop timer:", e);
      if (showError) {
        setError({
          title: "Failed to Stop Timer",
          body: e instanceof Error ? e.message : "An error occurred while stopping the timer. Please try again."
        });
      }
      // Don't update isRunning - keep it as true since stop failed
      return false;
    }
  }, []); // Empty deps - only uses stable state setters

  // Separate effect for elapsed time when running
  useEffect(() => {
    if (isRunning && startTs !== null) {
      // Clean up any existing interval
      if (elapsedInterval.current) {
        clearInterval(elapsedInterval.current);
      }

      // Update elapsed time every second
      elapsedInterval.current = setInterval(() => {
        const now = Date.now();
        const elapsed = now - startTs;
        setElapsedTs(elapsed);

        // Check for 24-hour auto-stop (check every minute to avoid excessive checks)
        const timeSinceLastCheck = now - lastAutoStopCheck.current;

        if (elapsed >= TWENTY_FOUR_HOURS_MS && timeSinceLastCheck >= ONE_MINUTE_MS) {
          lastAutoStopCheck.current = now;
          // Auto-stop timer that's been running for 24+ hours
          // Don't show error notification for auto-stop (silent failure is acceptable)
          console.warn("Timer has been running for 24+ hours, auto-stopping");
          performStop(false).catch(err => {
            console.error("Failed to auto-stop timer:", err);
          });
        }

        // Check for 50-minute pomodoro alert
        if (
          pomodoroEnabled.current &&
          pomodoroWorkStartTs.current !== null &&
          !pomodoroAlertShown.current
        ) {
          const workElapsed = now - pomodoroWorkStartTs.current;
          if (workElapsed >= POMODORO_WORK_MS) {
            pomodoroAlertShown.current = true;
            pomodoroBreakStartTs.current = now;
            playPomodoroAlert();
            setShowPomodoroModal(true);
          }
        }
      }, 1000);

      // Initial update
      const initialElapsed = Date.now() - startTs;
      setElapsedTs(initialElapsed);
      lastAutoStopCheck.current = Date.now();

      // Check immediately if already past 24 hours
      if (initialElapsed >= TWENTY_FOUR_HOURS_MS) {
        console.warn("Timer has been running for 24+ hours, auto-stopping");
        // Don't show error notification for auto-stop (silent failure is acceptable)
        performStop(false).catch(err => {
          console.error("Failed to auto-stop timer:", err);
        });
      }
    } else {
      if (elapsedInterval.current) {
        clearInterval(elapsedInterval.current);
        elapsedInterval.current = null;
      }
      if (!isRunning) {
        setElapsedTs(0);
        lastAutoStopCheck.current = 0;
      }
    }

    return () => {
      if (elapsedInterval.current) {
        clearInterval(elapsedInterval.current);
        elapsedInterval.current = null;
      }
    };
  }, [isRunning, startTs, performStop]);

  const onStart = async () => {
    // For new tasks, ensure we use the selected project and task name
    if (newTask) {
      const nameErr = validateTaskName(taskName);
      if (nameErr) {
        setTaskNameError(nameErr);
        return;
      }
      if (!selectedProjectId) {
        console.error("Could not start: missing project");
        return;
      }
      
      // Update currentTask with selected project and task name.
      // Do not forward the previous task id: the service-layer dedup guard in
      // TaskService.set already reuses an existing task when name+project_id
      // match, so forwarding the id here would cause sessions to be logged
      // against the wrong task when the user changes the name or project.
      setCurrentTask({
        name: taskName.trim(),
        project_id: selectedProjectId
      } as TaskModel);
    } else {
      // For existing tasks, validate currentTask
      if (!currentTask.current || !currentTask.current?.project_id) {
        if (process.env.NODE_ENV === 'development') {
          console.error("Could not start undefined task:", JSON.stringify(currentTask.current));
        }
        return;
      }
    }

    // Ensure currentTask has the latest task name if it was edited
    if (taskName?.trim() && taskName.trim() != currentTask.current?.name?.trim()) {
      console.info("Task names do not match. Syncing...")
      setCurrentTask({
        ...currentTask.current,
        name: taskName.trim()
      });
    }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const started: number = (typeof window !== 'undefined' && (window as any).tp && (window as any).tp.start) ? await (window as any).tp.start(currentTask.current) : -1;

    if (started >= 0 && currentTask.current) {
      setCurrentTask({
        ...currentTask.current,
        id: started,
        name: currentTask.current.name ?? taskName ?? ''
      });
      const now = Date.now();
      setStartTs(now);
      setIsRunning(true);
      // Clear any pending end-time correction panel from the previous session
      setLastStoppedSession(null);
      setEditEndTime('');
      setEditEndTimeError(null);
      setEditSaved(false);
      // Reset pomodoro cycle for the new session
      pomodoroWorkStartTs.current = now;
      pomodoroAlertShown.current = false;
      pomodoroBreakStartTs.current = null;
      setShowPomodoroModal(false);
      // Capture the session ID for break-time recording
      if (typeof window !== 'undefined' && window.tp?.getState) {
        try {
          const state = await window.tp.getState();
          if (state.sessionId) currentSessionId.current = state.sessionId;
        } catch {
          // Non-critical — session ID will be null and break recording skipped
        }
      }
    }
  };

  const onStop = async () => {
    await performStop(true);
  };

  const getTaskById = (id: number): TaskModel => {
    for(const i in tasks) {
      if (id === tasks[i].id) return tasks[i];
    }

    return {} as TaskModel;
  }

  const onTaskChange = (v: string) => {
    const task_id = Number(v); // TODO there needs to be a cleaner way to do this.

    const isNewTask = !!!v;

    if (isNewTask) {
      // Switching to new task mode: reset currentTask and keep selectedProjectId
      // (user can change it via project selector)
      setCurrentTask({
        name: taskName,
        project_id: selectedProjectId || undefined
      } as TaskModel);
      toggleNewTask(true);
    } else {
      // Switching to existing task: clear any task name validation error
      setTaskNameError(null);
      // Selecting an existing task: load the task and update selectedProjectId to match
    const someTask = getTaskById(task_id);
    setCurrentTask(someTask);
      if (someTask?.project_id) {
        setSelectedProjectId(someTask.project_id);
      }
      toggleNewTask(false);
    }
  };

  const onProjectSelect = (id: number) => {
    // Always allow updating project_id when creating a new task
    // (when newTask is true or when there's no existing task id)
    if (newTask || !currentTask.current?.id) {
      setCurrentTask({
        ...currentTask.current,
        name: currentTask.current?.name ?? taskName ?? "",
        project_id: id
      });
    }
  }

  const allowStart = useMemo((): boolean => {
    // Block start when there is a task name validation error
    if (taskNameError) {
      return false;
    }

    // is this a new task?
    if (newTask && taskName.trim() && renderedTask?.project_id && renderedTask.project_id > -1) {
      return true;
    }

    // are we adding a session to an existing task?
    if (renderedTask?.id && tasks.length > 0) {
      return true;
    }

    return false;
  }, [taskNameError, taskName, newTask, renderedTask, tasks.length]);

  // useEffect(() => {
  //   console.log("current task:", JSON.stringify(currentTask));
  // }, [currentTask])

  // const isSelected = useMemo((): boolean => {
  //   //t.id === currentTask.current?.id
  //   //console.log(JSON.stringify(currentTask));
  //   return false;
  // }, [currentTask.current]) // TODO not sure this is needed.

  const onSaveEndTime = async () => {
    if (!lastStoppedSession) return;

    // Parse the datetime-local string to epoch ms
    const parsedMs = new Date(editEndTime).getTime();

    if (!editEndTime || isNaN(parsedMs)) {
      setEditEndTimeError('Enter a valid date and time.');
      return;
    }

    if (parsedMs <= lastStoppedSession.startTs) {
      setEditEndTimeError('End time must be after the session start time.');
      return;
    }

    if (parsedMs > Date.now()) {
      setEditEndTimeError('End time cannot be in the future.');
      return;
    }

    if (typeof window !== 'undefined' && window.tp?.updateSessionEndTime) {
      const ok: boolean = await window.tp.updateSessionEndTime(lastStoppedSession.id, parsedMs);
      if (ok) {
        setEditSaved(true);
        setEditEndTimeError(null);
        setLastStoppedSession({ ...lastStoppedSession, endTs: parsedMs });
      } else {
        setEditEndTimeError('Could not save the new end time. Please try again.');
      }
    } else {
      setEditEndTimeError('End time correction is not available in this environment.');
    }
  };

  /**
   * Called when the user clicks OK on the pomodoro break modal.
   * Records the break duration against the current session and resets the cycle.
   */
  const onPomodoroOk = useCallback(async () => {
    const breakMs = pomodoroBreakStartTs.current !== null
      ? Math.max(0, Date.now() - pomodoroBreakStartTs.current)
      : 0;

    if (currentSessionId.current && breakMs > 0) {
      try {
        if (typeof window !== 'undefined' && window.tp?.addBreakTime) {
          await window.tp.addBreakTime(currentSessionId.current, breakMs);
        }
      } catch (e) {
        console.warn('Could not record pomodoro break time:', e);
      }
    }

    // Reset cycle so the 50-min countdown starts fresh
    pomodoroWorkStartTs.current = Date.now();
    pomodoroAlertShown.current = false;
    pomodoroBreakStartTs.current = null;
    setShowPomodoroModal(false);
  }, []);

  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);

  return (
    <>
      {error && (
        <NotifyBox
          opts={error}
          close={() => setError(null)}
        />
      )}
      {showPomodoroModal && isRunning && (
        <PomodoroModal onOk={onPomodoroOk} />
      )}
      <div className="header">
        <h1 className="title">Timer</h1>
        <div style={{ padding: '10px 14px' }}>{mounted ? wallClock : null}</div>
      </div>

      <div className="content">
        <section>
          <label htmlFor="timer-task">Task</label>
          <div style={{ display: 'grid', gap: 8 }}>
            <div className="row" style={{ alignItems: 'center' }}>
              <select
                id="timer-task"
                value={selectedTaskId}
                onChange={(e) => { setSelectedTaskId(e.target.value === '' ? '' : Number(e.target.value)); onTaskChange(e.target.value); }}
                style={{ flex: 2, minWidth: 100 }}
              >
                <option value="">Select a task</option>
                {tasks.length > 0 && tasks.map((t, idx) => (
                  <option key={t.id !== undefined ? `${t.id}-${t.name}` : `task-${idx}`} value={t.id}>({(t?.project_id ? projectNames[t.project_id] : "No Project") + ") " + t.name}</option>
                ))}
              </select>
              { newTask &&
                <>
                  <div style={{ padding: 2}}>- OR -</div>
                  <div style={{ flex: 2, minWidth: 100, display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <input
                      type="text"
                      placeholder={'enter task name'}
                      value={taskName}
                      onChange={(e) => {
                        const val = e.target.value;
                        setTaskName(val);
                        setTaskNameError(val.trim() ? validateTaskName(val) : null);
                      }}
                      style={{ width: '100%', boxSizing: 'border-box' }}
                      disabled={!newTask}
                      aria-describedby={taskNameError ? 'task-name-error' : 'task-name-counter'}
                      aria-invalid={!!taskNameError}
                    />
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75em' }}>
                      {taskNameError
                        ? <span id="task-name-error" role="alert" style={{ color: 'var(--color-danger, #c0392b)' }}>{taskNameError}</span>
                        : <span />
                      }
                      <span
                        id="task-name-counter"
                        style={{ marginLeft: 'auto', color: taskName.length > TASK_NAME_MAX_LEN ? 'var(--color-danger, #c0392b)' : 'inherit' }}
                        aria-live="polite"
                        aria-label={`${taskName.length} of ${TASK_NAME_MAX_LEN} characters used`}
                      >
                        {taskName.length}/{TASK_NAME_MAX_LEN}
                      </span>
                    </div>
                  </div>
                </>
              }
            </div>
          </div>
        </section>

        { newTask && 
          <section>
            <label htmlFor="timer-project">Project</label>
            <select 
              id="timer-project"
              value={selectedProjectId}
              onChange={(e) => { setSelectedProjectId(e.target.value === '' ? '' : Number(e.target.value)); onProjectSelect(Number(e.target.value)); }}
              disabled={!newTask}
            >
              <option value="">Select a project</option>
              {projects.length > 0 && projects.map((p, idx) => (
                <option key={p.id !== undefined ? `${p.id}-${p.name}` : `proj-${idx}`} value={p.id}>{p.name}</option>
              ))}
            </select>
          </section>}

        <div className="row">
          <button onClick={onStart} disabled={!allowStart || isRunning}>Start</button>
          <button className="danger" onClick={onStop} disabled={!isRunning}>Stop</button>
        </div>

        <div className="stats">
          <div><span className="label">Elapsed:</span> {msToHMS(elapsedTs)}</div>
          <div><span className="label">Status:</span> {isRunning ? 'Running' : 'Idle'}</div>
        </div>

        {lastStoppedSession && !isRunning && (
          <section aria-label="Correct end time">
            <label htmlFor="timer-end-time">Correct end time</label>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <input
                id="timer-end-time"
                type="datetime-local"
                value={editEndTime}
                min={epochMsToDatetimeLocal(lastStoppedSession.startTs + 1000)}
                max={epochMsToDatetimeLocal(nowMs)}
                onFocus={() => setNowMs(Date.now())}
                onChange={(e) => {
                  setEditEndTime(e.target.value);
                  setEditEndTimeError(null);
                  setEditSaved(false);
                }}
                aria-label="End time"
                data-testid="edit-end-time-input"
                aria-describedby={editEndTimeError ? 'edit-end-time-error' : undefined}
                aria-invalid={!!editEndTimeError}
              />
              {editEndTimeError && (
                <span
                  id="edit-end-time-error"
                  role="alert"
                  style={{ color: 'var(--color-danger, #c0392b)', fontSize: '0.85em' }}
                >
                  {editEndTimeError}
                </span>
              )}
              {editSaved && (
                <span style={{ color: 'var(--color-success, #27ae60)', fontSize: '0.85em' }}>
                  End time updated.
                </span>
              )}
              <button onClick={onSaveEndTime} disabled={editSaved}>
                Save end time
              </button>
            </div>
          </section>
        )}
      </div>
    </>
  );
}
