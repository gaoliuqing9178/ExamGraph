import {
  createRouter,
  createWebHistory,
  type Router,
  type RouterHistory,
  type RouteRecordRaw,
} from 'vue-router';

import EvalView from '../views/EvalView.vue';
import GraphView from '../views/GraphView.vue';
import HomeView from '../views/HomeView.vue';
import ImportView from '../views/ImportView.vue';
import LearnView from '../views/LearnView.vue';
import ListView from '../views/ListView.vue';
import NewCourseView from '../views/NewCourseView.vue';
import PlanView from '../views/PlanView.vue';
import QuizView from '../views/QuizView.vue';
import SettingsView from '../views/SettingsView.vue';
import SetupView from '../views/SetupView.vue';

/** §6.1 的 11 条路由 */
export const routes: RouteRecordRaw[] = [
  { path: '/', name: 'home', component: HomeView },
  { path: '/new', name: 'new-course', component: NewCourseView },
  { path: '/c/:id/import/:jobId', name: 'import', component: ImportView },
  { path: '/c/:id/setup', name: 'setup', component: SetupView },
  { path: '/c/:id/quiz', name: 'quiz', component: QuizView },
  { path: '/c/:id/plan', name: 'plan', component: PlanView },
  { path: '/c/:id/learn/:nodeId', name: 'learn', component: LearnView },
  { path: '/c/:id/graph', name: 'graph', component: GraphView },
  { path: '/c/:id/list', name: 'list', component: ListView },
  { path: '/c/:id/settings', name: 'settings', component: SettingsView },
  { path: '/eval', name: 'eval', component: EvalView },
];

export function createAppRouter(history: RouterHistory = createWebHistory()): Router {
  return createRouter({ history, routes });
}

export interface NavItem {
  name: string;
  label: string;
  to: string;
}

export const navItems: NavItem[] = [
  { name: 'home', label: '课程列表', to: '/' },
  { name: 'new-course', label: '新建课程', to: '/new' },
  { name: 'import', label: '导入进度', to: '/c/c_demo/import/job_demo' },
  { name: 'plan', label: '今日计划', to: '/c/c_demo/plan' },
  { name: 'learn', label: '学习页', to: '/c/c_demo/learn/n_demo' },
  { name: 'eval', label: '可行性矩阵', to: '/eval' },
];
