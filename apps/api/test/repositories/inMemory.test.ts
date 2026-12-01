import { createInMemoryRepositories } from '../../src/repositories/inMemory';
import { runRepositoryContract } from './contract';

runRepositoryContract('in-memory', async () => createInMemoryRepositories());
