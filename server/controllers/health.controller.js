import { monthFigures, healthScoreFrom, currentMonth } from '../services/money.js';

export const calculateHealthScore = async (userId) => healthScoreFrom(await monthFigures(userId, currentMonth()));

export const getHealthScore = async (req, res, next) => {
  try {
    res.json(await calculateHealthScore(req.user.id));
  } catch (e) {
    next(e);
  }
};
