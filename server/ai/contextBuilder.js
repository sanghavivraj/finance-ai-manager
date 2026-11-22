import FinancialIntelligenceEngine from './financialIntelligenceEngine.js';

class ContextBuilder {
  constructor(userId) {
    this.financialEngine = new FinancialIntelligenceEngine(userId);
  }

  async buildContext() {
    const financialContext = await this.financialEngine.getFinancialContext();

    // Build structured context for AI
    const structuredContext = {
      monthlyIncome: financialContext.monthlyIncome,
      budgets: financialContext.budgets.map(budget => ({
        category: budget.category_name,
        allocated: budget.amount,
        spent: budget.spent,
        remaining: budget.amount - budget.spent
      })),
      healthScore: financialContext.healthScore,
      // Totals per category and month only: the raw ledger is never sent to the AI provider
      monthlySpendByCategory: Object.entries((financialContext.expenseHistory || []).reduce((acc, e) => {
        const k = `${e.category}|${e.month}`; acc[k] = (acc[k] || 0) + parseFloat(e.amount || 0); return acc;
      }, {})).map(([k, total]) => { const [category, month] = k.split('|'); return { category, month: Number(month), total: Math.round(total) }; }),
      goals: (financialContext.goals || []).map(goal => ({
        id: goal.id,
        name: goal.name || 'Savings Goal',
        targetAmount: parseFloat(goal.targetAmount || goal.target_amount || 0),
        currentAmount: parseFloat(goal.currentAmount || goal.current_amount || 0),
        deadline: goal.deadline
      }))
    };

    return structuredContext;
  }
}

export default ContextBuilder;