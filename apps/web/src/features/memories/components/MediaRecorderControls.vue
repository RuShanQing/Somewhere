<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue';

defineOptions({ name: 'MediaRecorderControls' });

const emit = defineEmits<{ recorded: [blob: Blob, fileName: string] }>();

type Stage = 'idle' | 'requesting' | 'recording' | 'ready' | 'error';

const stage = ref<Stage>('idle');
const message = ref<string | null>(null);
const previewUrl = ref<string | null>(null);
const hasRecording = ref(false);
let recorder: MediaRecorder | null = null;
let stream: MediaStream | null = null;
let chunks: Blob[] = [];
let recordedBlob: Blob | null = null;
let disposed = false;

function supported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.MediaRecorder !== 'undefined' &&
    typeof navigator.mediaDevices?.getUserMedia === 'function'
  );
}

function stopTracks(): void {
  for (const track of stream?.getTracks() ?? []) {
    track.stop();
  }
  stream = null;
}

function cleanup(): void {
  stopTracks();
  recorder = null;
  if (previewUrl.value) {
    URL.revokeObjectURL(previewUrl.value);
    previewUrl.value = null;
  }
}

onBeforeUnmount(() => {
  disposed = true;
  cleanup();
});

async function start(): Promise<void> {
  if (stage.value === 'requesting' || stage.value === 'recording') {
    return;
  }
  if (!supported()) {
    stage.value = 'error';
    message.value = '此设备不支持录音，请改用文件上传。';
    return;
  }
  stage.value = 'requesting';
  message.value = '正在请求麦克风权限…';
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    if (disposed) {
      stopTracks();
      return;
    }
    chunks = [];
    recordedBlob = null;
    hasRecording.value = false;
    if (previewUrl.value) {
      URL.revokeObjectURL(previewUrl.value);
      previewUrl.value = null;
    }
    recorder = new MediaRecorder(stream);
    recorder.ondataavailable = (event: BlobEvent) => {
      if (event.data.size > 0) {
        chunks.push(event.data);
      }
    };
    recorder.onerror = () => {
      stage.value = 'error';
      message.value = '录音中断，请重试或改用文件上传。';
      stopTracks();
    };
    recorder.onstop = () => {
      if (disposed) return;
      const mimeType = recorder?.mimeType || 'audio/webm';
      stopTracks();
      const blob = new Blob(chunks, { type: mimeType });
      if (blob.size === 0) {
        stage.value = 'error';
        message.value = '录音文件为空，请重试或改用文件上传。';
        return;
      }
      recordedBlob = blob;
      hasRecording.value = true;
      previewUrl.value = URL.createObjectURL(blob);
      stage.value = 'ready';
      message.value = '录音完成，可先试听再上传。';
    };
    recorder.start();
    stage.value = 'recording';
    message.value = '正在录音，按「停止录音」结束。';
  } catch {
    cleanup();
    stage.value = 'error';
    message.value = '麦克风权限被拒绝或不可用，请改用文件上传。';
  }
}

function stop(): void {
  if (recorder?.state === 'recording') {
    recorder.stop();
  }
}

function upload(): void {
  if (!recordedBlob) {
    return;
  }
  emit('recorded', recordedBlob, `recording-${Date.now()}.webm`);
  message.value = '录音已交给上传流程，仍需确认版权并保存记忆。';
}

function discard(): void {
  cleanup();
  recordedBlob = null;
  chunks = [];
  hasRecording.value = false;
  stage.value = 'idle';
  message.value = null;
}
</script>

<template>
  <div class="recorder" data-media-recorder>
    <div class="recorder-actions">
      <button
        type="button"
        class="button button-quiet"
        :disabled="stage === 'requesting' || stage === 'recording'"
        aria-label="开始录音"
        @click="start"
      >
        开始录音
      </button>
      <button
        type="button"
        class="button button-quiet"
        :disabled="stage !== 'recording'"
        aria-label="停止录音"
        @click="stop"
      >
        停止录音
      </button>
      <button
        type="button"
        class="button button-quiet"
        :disabled="!hasRecording"
        aria-label="上传录音"
        @click="upload"
      >
        上传录音
      </button>
      <button
        type="button"
        class="button button-quiet"
        :disabled="stage !== 'ready' && stage !== 'error'"
        aria-label="放弃录音"
        @click="discard"
      >
        放弃
      </button>
    </div>
    <span
      v-if="stage === 'recording'"
      class="recorder-pulse"
      aria-hidden="true"
    ></span>
    <audio
      v-if="previewUrl"
      :src="previewUrl"
      controls
      preload="none"
      aria-label="录音试听"
    ></audio>
    <p v-if="message" class="form-status" role="status" aria-live="polite">{{ message }}</p>
  </div>
</template>

<style scoped>
.recorder-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.recorder audio {
  display: block;
  margin-top: 8px;
  max-width: 100%;
}
.recorder-pulse {
  display: inline-block;
  width: 8px;
  height: 8px;
  margin-top: 8px;
  border-radius: 50%;
  background: var(--red);
}
</style>
