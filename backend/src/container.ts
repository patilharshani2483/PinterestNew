import { AdminRepository } from './repositories/adminRepository.js';
import { CategoryRepository } from './repositories/categoryRepository.js';
import { CollectionRepository } from './repositories/collectionRepository.js';
import { ImageRepository } from './repositories/imageRepository.js';
import { MessageRepository } from './repositories/messageRepository.js';
import { ProfileRepository } from './repositories/profileRepository.js';
import { ProjectRepository } from './repositories/projectRepository.js';
import { SocialRepository } from './repositories/socialRepository.js';
import { UserRepository } from './repositories/userRepository.js';
import { VideoRepository } from './repositories/videoRepository.js';
import { AuthService } from './services/authService.js';
import { CollectionService } from './services/collectionService.js';
import { ImageService } from './services/imageService.js';
import { LiveMediaService } from './services/liveMediaService.js';
import { MessageService } from './services/messageService.js';
import { ProfileService } from './services/profileService.js';
import { ProjectService } from './services/projectService.js';
import { VideoService } from './services/videoService.js';

/** Composition root: the only place that knows which storage implementation is in use. */
export const imageRepository = new ImageRepository();
export const videoRepository = new VideoRepository();
export const projectRepository = new ProjectRepository();
export const categoryRepository = new CategoryRepository();
export const collectionRepository = new CollectionRepository();
export const userRepository = new UserRepository();
export const socialRepository = new SocialRepository();

export const imageService = new ImageService(imageRepository, projectRepository);
export const videoService = new VideoService(videoRepository);
export const liveMediaService = new LiveMediaService();
export const projectService = new ProjectService(
  projectRepository,
  categoryRepository,
  imageService,
  videoService,
  userRepository,
  collectionRepository,
  socialRepository,
  liveMediaService,
);
export const collectionService = new CollectionService(collectionRepository, imageService);
export const profileService = new ProfileService(new ProfileRepository(), userRepository, imageService);
export const messageService = new MessageService(new MessageRepository());
export const authService = new AuthService(new AdminRepository(), userRepository);
