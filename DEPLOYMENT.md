  # Fashion Insight App - Deployment Guide

  This document outlines the steps required to deploy the Fashion Insight app, which consists of a Laravel backend API and a React Native mobile application.

  ## Prerequisites

  - AWS account (for backend hosting and S3 storage)
  - GitHub account (for version control and CI/CD)
  - Apple Developer account (for iOS App Store)
  - Google Play Developer account (for Android Play Store)
  - Stripe account (for payment processing)
  - Domain name for your API

  ## Deployment Checklistaz

  - [ ] Configure environment variables
  - [ ] Set up database
  - [ ] Deploy backend to AWS
  - [ ] Configure storage for user uploads
  - [ ] Set up CI/CD pipeline
  - [ ] Build and submit mobile apps
  - [ ] Set up monitoring
  - [ ] Perform post-deployment tests

  ## 1. Backend Deployment (Laravel on AWS)

  ### 1.1 Prepare the Environment

  1. Create a production `.env` file based on `.env.example`:
    ```
    cp backend/.env.example backend/.env.production
    ```

  2. Configure production environment variables:
    ```
    APP_NAME="Fashion Insight"
    APP_ENV=production
    APP_KEY=base64:YOUR_GENERATED_KEY
    APP_DEBUG=false
    APP_URL=https://api.your-domain.com
    
    DB_CONNECTION=mysql
    DB_HOST=your-rds-instance.region.rds.amazonaws.com
    DB_PORT=3306
    DB_DATABASE=fashion_insight
    DB_USERNAME=your_db_username
    DB_PASSWORD=your_secure_password
    
    BROADCAST_DRIVER=log
    CACHE_DRIVER=redis
    QUEUE_CONNECTION=redis
    SESSION_DRIVER=redis
    SESSION_LIFETIME=120
    
    REDIS_HOST=your-redis-host
    REDIS_PASSWORD=null
    REDIS_PORT=6379
    
    AWS_ACCESS_KEY_ID=your_aws_access_key
    AWS_SECRET_ACCESS_KEY=your_aws_secret_key
    AWS_DEFAULT_REGION=us-east-1
    AWS_BUCKET=your-s3-bucket-name
    
    STRIPE_KEY=your_stripe_publishable_key
    STRIPE_SECRET=your_stripe_secret_key
    STRIPE_WEBHOOK_SECRET=your_stripe_webhook_secret
    
    SANCTUM_STATEFUL_DOMAINS=api.your-domain.com
    SESSION_DOMAIN=.your-domain.com
    ```

  ### 1.2 Set Up AWS Resources

  1. Create RDS MySQL database:
    - Instance class: db.t3.small (minimum for production)
    - Multi-AZ deployment: Yes (for high availability)
    - Storage: 20GB minimum, with automatic scaling
    - VPC: Create new or use existing with proper security groups

  2. Create S3 bucket for user uploads:
    - Enable proper CORS settings for your domains
    - Configure bucket policy for public read access on specific directories

  3. Set up Elastic Beanstalk environment:
    - Platform: PHP 8.1
    - Instance type: t3.small (minimum)
    - Load balancer: Application Load Balancer
    - Configure scaling policies based on CPU utilization

  ### 1.3 Deploy Backend Code

  1. Build the production Laravel application:
    ```bash
    cd backend
    composer install --optimize-autoloader --no-dev
    php artisan config:cache
    php artisan route:cache
    php artisan view:cache
    ```

  2. Deploy to AWS Elastic Beanstalk:
    ```bash
    # Using the AWS EB CLI
    eb init
    eb create production-environment
    ```

  3. Run database migrations:
    ```bash
    php artisan migrate --force
    ```

  4. Set up scheduled tasks:
    - Configure a cron job to run Laravel scheduler:
      ```
      * * * * * cd /var/www/html && php artisan schedule:run >> /dev/null 2>&1
      ```

  ### 1.4 Configure Web Server

  1. Configure Nginx/Apache:
    - Enable HTTPS with Let's Encrypt
    - Set up proper headers for security
    - Configure proper caching rules

  2. Set up Cloudfront distribution (optional):
    - Connect to S3 bucket for static assets
    - Configure cache behaviors
    - Set up custom domain with SSL certificate

  ## 2. Frontend Deployment (React Native)

  ### 2.1 Update API Configuration

  1. Create a production configuration in the frontend project:
    ```bash
    cd frontend
    cp .env.example .env.production
    ```

  2. Configure the production API endpoint:
    ```
    API_BASE_URL=https://api.your-domain.com/api
    STRIPE_PUBLISHABLE_KEY=your_stripe_publishable_key
    ```

  ### 2.2 Update app.json for Expo

  ```json
  {
    "expo": {
      "name": "Fashion Insight",
      "slug": "fashion-insight",
      "version": "1.0.0",
      "orientation": "portrait",
      "icon": "./assets/icon.png",
      "splash": {
        "image": "./assets/splash-icon.png",
        "resizeMode": "contain",
        "backgroundColor": "#ffffff"
      },
      "updates": {
        "fallbackToCacheTimeout": 0
      },
      "assetBundlePatterns": [
        "**/*"
      ],
      "ios": {
        "supportsTablet": true,
        "bundleIdentifier": "com.fashioninsight.app",
        "buildNumber": "1"
      },
      "android": {
        "adaptiveIcon": {
          "foregroundImage": "./assets/adaptive-icon.png",
          "backgroundColor": "#ffffff"
        },
        "package": "com.fashioninsight.app",
        "versionCode": 1
      },
      "web": {
        "favicon": "./assets/favicon.png"
      },
      "extra": {
        "eas": {
          "projectId": "your-expo-project-id"
        }
      }
    }
  }
  ```

  ### 2.3 Configure EAS Build

  Create an `eas.json` file in the frontend directory:

  ```json
  {
    "cli": {
      "version": ">= 0.52.0"
    },
    "build": {
      "production": {
        "node": "16.13.0",
        "env": {
          "API_BASE_URL": "https://api.your-domain.com/api",
          "EXPO_USE_COMMUNITY_AUTOLINKING": "1"
        },
        "ios": {
          "resourceClass": "m1-medium"
        },
        "android": {
          "buildType": "app-bundle"
        }
      },
      "preview": {
        "extends": "production",
        "distribution": "internal",
        "android": {
          "buildType": "apk"
        }
      }
    },
    "submit": {
      "production": {
        "ios": {
          "appleId": "your-apple-id@example.com",
          "ascAppId": "your-asc-app-id",
          "appleTeamId": "YOUR_APPLE_TEAM_ID"
        },
        "android": {
          "serviceAccountKeyPath": "path/to/service-account-key.json",
          "track": "internal"
        }
      }
    }
  }
  ```

  ### 2.4 Build and Submit Mobile Apps

  1. Install EAS CLI:
    ```bash
    npm install -g eas-cli
    ```

  2. Log in to your Expo account:
    ```bash
    eas login
    ```

  3. Configure your project:
    ```bash
    eas build:configure
    ```

  4. Build the iOS version:
    ```bash
    eas build --platform ios --profile production
    ```

  5. Build the Android version:
    ```bash
    eas build --platform android --profile production
    ```

  6. Submit to app stores:
    ```bash
    # For iOS
    eas submit --platform ios --profile production
    
    # For Android
    eas submit --platform android --profile production
    ```

  ## 3. Set Up CI/CD Pipeline with GitHub Actions

  ### 3.1 Backend CI/CD Workflow

  Create `.github/workflows/backend-deploy.yml`:

  ```yaml
  name: Deploy Laravel Backend

  on:
    push:
      branches:
        - main
      paths:
        - 'backend/**'

  jobs:
    deploy:
      runs-on: ubuntu-latest
      
      steps:
        - uses: actions/checkout@v2
        
        - name: Setup PHP
          uses: shivammathur/setup-php@v2
          with:
            php-version: '8.1'
            extensions: mbstring, xml, ctype, iconv, intl, pdo_mysql, bcmath, zip
            coverage: none
        
        - name: Install Dependencies
          run: |
            cd backend
            composer install --prefer-dist --no-progress --no-interaction --optimize-autoloader --no-dev
        
        - name: Generate Application Key
          run: |
            cd backend
            php artisan key:generate --force
        
        - name: Cache Config
          run: |
            cd backend
            php artisan config:cache
            php artisan route:cache
        
        - name: Deploy to Elastic Beanstalk
          uses: einaregilsson/beanstalk-deploy@v21
          with:
            aws_access_key: ${{ secrets.AWS_ACCESS_KEY_ID }}
            aws_secret_key: ${{ secrets.AWS_SECRET_ACCESS_KEY }}
            application_name: fashion-insight-app
            environment_name: production
            version_label: ${{ github.sha }}
            region: us-east-1
            deployment_package: backend.zip
          env:
            CI: true
        
        - name: Execute Migrations
          env:
            DB_HOST: ${{ secrets.DB_HOST }}
            DB_DATABASE: ${{ secrets.DB_DATABASE }}
            DB_USERNAME: ${{ secrets.DB_USERNAME }}
            DB_PASSWORD: ${{ secrets.DB_PASSWORD }}
          run: |
            cd backend
            php artisan migrate --force
  ```

  ### 3.2 Frontend CI/CD Workflow

  Create `.github/workflows/frontend-build.yml`:

  ```yaml
  name: Build Frontend App

  on:
    push:
      branches:
        - main
      paths:
        - 'frontend/**'

  jobs:
    build:
      runs-on: ubuntu-latest
      
      steps:
        - uses: actions/checkout@v2
        
        - name: Setup Node.js
          uses: actions/setup-node@v2
          with:
            node-version: '16'
        
        - name: Install dependencies
          run: |
            cd frontend
            npm install
        
        - name: Setup Expo and EAS
          uses: expo/expo-github-action@v8
          with:
            eas-version: latest
            token: ${{ secrets.EXPO_TOKEN }}
        
        - name: Build Preview
          run: |
            cd frontend
            eas build --platform all --profile preview --non-interactive
        
        - name: Notify Team
          uses: 8398a7/action-slack@v3
          with:
            status: ${{ job.status }}
            fields: repo,message,commit,author,action,eventName,ref,workflow,job,took
            text: 'New preview build available'
          env:
            SLACK_WEBHOOK_URL: ${{ secrets.SLACK_WEBHOOK_URL }}
          if: always()
  ```

  ## 4. Set Up Monitoring and Analytics

  ### 4.1 Backend Monitoring

  1. Configure Laravel Telescope in development:
    ```bash
    cd backend
    composer require laravel/telescope --dev
    php artisan telescope:install
    php artisan migrate
    ```

  2. Set up AWS CloudWatch for production:
    - Configure log groups for Laravel logs
    - Set up alarms for error rates and response times
    - Create a dashboard for key metrics

  ### 4.2 Frontend Monitoring

  1. Integrate Sentry for error tracking:
    ```bash
    cd frontend
    npm install @sentry/react-native
    ```

  2. Update your App.js to initialize Sentry:
    ```javascript
    import * as Sentry from '@sentry/react-native';

    Sentry.init({
      dsn: 'your-sentry-dsn',
      environment: process.env.NODE_ENV,
    });
    ```

  ## 5. Post-Deployment Tasks

  ### 5.1 Backend Verification

  1. Run health check to ensure API is responding:
    ```bash
    curl https://api.your-domain.com/api/health
    ```

  2. Verify critical endpoints are working:
    ```bash
    # Auth endpoints
    curl -X POST https://api.your-domain.com/api/auth/login

    # Outfit endpoints
    curl -H "Authorization: Bearer TEST_TOKEN" https://api.your-domain.com/api/outfits
    ```

  ### 5.2 Frontend Verification

  1. Verify the app can:
    - Register/login users
    - Upload and analyze outfits
    - Save outfits to lookbook
    - Access style insights
    - Process subscription payments

  ### 5.3 Load Testing

  1. Use k6 or JMeter to perform load testing:
    ```bash
    k6 run load-test-script.js
    ```

  ## 6. Backup Strategy

  1. Configure automated database backups:
    - Daily RDS snapshots with 7-day retention
    - Weekly backups stored in S3 with 90-day retention

  2. Set up backup for user uploads:
    - Configure S3 cross-region replication for disaster recovery

  ## 7. Security Considerations

  1. Enable AWS WAF for the API:
    - Configure rate limiting
    - Set up IP blocking for suspicious activity
    - Enable protection against common attacks

  2. Regular security audits:
    - Schedule quarterly security reviews
    - Use automated tools to scan for vulnerabilities
    - Keep dependencies up to date

  ## 8. Documentation

  1. Maintain API documentation:
    - Update Swagger/OpenAPI specs
    - Keep README files current
    - Document all environment variables

  2. Update user guides:
    - Admin documentation
    - User FAQs
    - Developer onboarding guide

  ---

  **Note:** This deployment plan should be reviewed and customized to your specific infrastructure requirements before execution. Ensure all secrets and credentials are stored securely and never committed to source control.