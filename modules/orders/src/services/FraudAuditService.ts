import { orderRepository } from '../infrastructure/prisma';

export interface AuditLogInput {
  entityType: 'ORDER' | 'SHIFT' | 'PAYMENT';
  entityId: string;
  actorId: string;
  reason: string;
  severity: 'INFO' | 'WARNING' | 'CRITICAL';
}

export class FraudAuditService {
  public async logSuspiciousActivity(log: AuditLogInput): Promise<void> {
    try {
      await orderRepository.executeAtomicTransaction(async (tx) => {
        await tx.auditLog.create({
          data: {
            entityType: log.entityType,
            entityId: log.entityId,
            userId: log.actorId,
            reason: log.reason,
            severity: log.severity,
          },
        });
      });
    } catch (error) {
      console.error('Failed to log suspicious activity', error);
      throw error;
    }
  }

  public async flagPostPrintCancellation(orderId: string, cashierId: string): Promise<void> {
    await this.logSuspiciousActivity({
      entityType: 'ORDER',
      entityId: orderId,
      actorId: cashierId,
      reason: 'Order cancelled after being sent to KDS/Printer.',
      severity: 'CRITICAL',
    });
  }

  public async flagManualDiscountOverride(orderId: string, cashierId: string, amount: number): Promise<void> {
    await this.logSuspiciousActivity({
      entityType: 'ORDER',
      entityId: orderId,
      actorId: cashierId,
      reason: `Manual discount override applied: ${amount}`,
      severity: 'WARNING',
    });
  }
}

export const fraudAuditService = new FraudAuditService();
