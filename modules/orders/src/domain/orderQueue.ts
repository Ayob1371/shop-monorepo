export interface QueueJob {
  id: string;
  type: 'PROCESS_ORDER' | 'RELEASE_RESERVATION';
  data: Record<string, unknown>;
}

export interface IOrderQueue {
  addJob(job: Omit<QueueJob, 'id'>): Promise<string>;
  processJobs(callback: (job: QueueJob) => Promise<void>): void;
}

export const ORDER_QUEUE_TOKEN = Symbol('IOrderQueue');
